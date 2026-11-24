import "reflect-metadata";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseApiEnv } from "@cinebridge/config";
import { createPrismaClient, type PrismaClient } from "@cinebridge/db";
import { createExpressApp } from "./app.js";
import { createApiContainer } from "./container.js";

const DATABASE_URL =
  process.env.DATABASE_URL ??
  "postgresql://cinebridge:cinebridge_dev@localhost:5433/cinebridge?schema=public";

describe("CineBridge API PostgreSQL integration", () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof createExpressApp>;
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    const env = parseApiEnv({
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      DATABASE_URL,
      REDIS_URL: process.env.REDIS_URL ?? "redis://localhost:6380",
      CORS_ORIGINS: "http://localhost:3000",
      SESSION_TOKEN_PEPPER: "integration-test-pepper-secret-32chars",
      SESSION_TTL_SECONDS: "3600",
      ADMIN_REQUIRE_MFA: "false",
    });

    prisma = createPrismaClient(env.DATABASE_URL);
    await prisma.$connect();

    const { container, pino } = createApiContainer(env, { prisma });
    app = createExpressApp(container, env, pino);
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.outboxEvent.deleteMany({
        where: { aggregateId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  });

  it("persists user, profile, preference, consent, session, audit event, and outbox event in Postgres", async () => {
    const suffix = randomUUID().slice(0, 8);
    const email = `integration-${suffix}@cinebridge.test`;
    const username = `int_${suffix}`;

    const health = await request(app).get("/health");
    expect(health.status).toBe(200);
    expect(health.body.checks.database).toBe("ok");

    const signup = await request(app).post("/v1/auth/signup").send({
      email,
      password: "PgIntegration2026!",
      username,
      displayName: "Integration Tester",
      countryCode: "GE",
      timezone: "Asia/Tbilisi",
    });

    expect(signup.status).toBe(201);
    const userId = signup.body.user.id as string;
    const token = signup.body.session.accessToken as string;
    createdUserIds.push(userId);

    // Verify protected endpoint hits real Postgres
    const me = await request(app).get("/v1/me").set("Authorization", `Bearer ${token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(email);
    expect(me.body.preference.currencyCode).toBe("GEL");

    // Verify OutboxEvent & AuditEvent persisted in Postgres
    const [outboxRows, auditRows, dbSessions] = await Promise.all([
      prisma.outboxEvent.findMany({ where: { aggregateId: userId } }),
      prisma.auditEvent.findMany({ where: { actorUserId: userId } }),
      prisma.session.findMany({ where: { userId } }),
    ]);

    expect(outboxRows).toHaveLength(1);
    expect(outboxRows[0]?.eventType).toBe("iam.user.registered");
    expect(outboxRows[0]?.status).toBe("PENDING");
    expect(auditRows.some((e) => e.action === "auth.signup")).toBe(true);
    // Ensure raw session token is NOT stored in DB
    expect(dbSessions[0]?.tokenHash).not.toBe(token);

    // Rotate & logout against Postgres
    const refresh = await request(app)
      .post("/v1/auth/refresh")
      .set("Authorization", `Bearer ${token}`);
    expect(refresh.status).toBe(200);
    const rotatedToken = refresh.body.session.accessToken as string;

    const logout = await request(app)
      .post("/v1/auth/logout")
      .set("Authorization", `Bearer ${rotatedToken}`);
    expect(logout.status).toBe(204);

    const rejected = await request(app)
      .get("/v1/me")
      .set("Authorization", `Bearer ${rotatedToken}`);
    expect(rejected.status).toBe(401);
  });
});
