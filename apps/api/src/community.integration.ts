import "reflect-metadata";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseApiEnv } from "@cinebridge/config";
import { createPrismaClient, type PrismaClient } from "@cinebridge/db";
import {
  GroundedLocalAIProvider,
  InMemoryVectorStoreProvider,
} from "@cinebridge/integrations";
import { FakeClock, InMemoryCacheService, InMemoryStorageProvider } from "@cinebridge/testing";
import { createExpressApp } from "./app.js";
import { createApiContainer } from "./container.js";

const DATABASE_URL =
  process.env.DATABASE_URL ??
  "postgresql://cinebridge:cinebridge_dev@localhost:5433/cinebridge?schema=public";

describe("CineBridge Phase 10 Film Clubs & Movie Night Outings PostgreSQL integration", () => {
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
      SESSION_TOKEN_PEPPER: "phase10-pg-integration-pepper-32chars",
      ADMIN_REQUIRE_MFA: "false",
      COMMERCIAL_MODE: "false",
    });

    prisma = createPrismaClient(env.DATABASE_URL);
    await prisma.$connect();

    const { container, pino } = createApiContainer(env, {
      prisma,
      cacheService: new InMemoryCacheService(),
      storageProvider: new InMemoryStorageProvider(new FakeClock()),
      aiProvider: new GroundedLocalAIProvider(),
      vectorStoreProvider: new InMemoryVectorStoreProvider(),
    });
    app = createExpressApp(container, env, pino);
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.outing.deleteMany({ where: { hostUserId: { in: createdUserIds } } });
      await prisma.club.deleteMany({ where: { ownerId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  });

  it("persists clubs, memberships, discussions, outings, poll votes, and milestones in PostgreSQL", async () => {
    const suffix = randomUUID().slice(0, 8);
    const u1 = await request(app).post("/v1/auth/signup").send({
      email: `p10-u1-${suffix}@cinebridge.test`,
      password: "CommunityPassword2026!",
      username: `p10u1_${suffix}`,
      displayName: "Host User",
    });
    const u2 = await request(app).post("/v1/auth/signup").send({
      email: `p10-u2-${suffix}@cinebridge.test`,
      password: "CommunityPassword2026!",
      username: `p10u2_${suffix}`,
      displayName: "Member User",
    });
    createdUserIds.push(u1.body.user.id as string, u2.body.user.id as string);
    const t1 = u1.body.session.accessToken as string;
    const t2 = u2.body.session.accessToken as string;

    const club = await request(app)
      .post("/v1/clubs")
      .set("Authorization", `Bearer ${t1}`)
      .send({
        name: `Tbilisi Film Club ${suffix}`,
        visibility: "PUBLIC",
        focusGenres: ["Drama", "Sci-Fi"],
      })
      .expect(201);

    await request(app)
      .post(`/v1/clubs/${club.body.id}/join`)
      .set("Authorization", `Bearer ${t2}`)
      .expect(200);

    await request(app)
      .post(`/v1/clubs/${club.body.id}/discussions`)
      .set("Authorization", `Bearer ${t2}`)
      .send({
        topic: "Georgian New Wave Retrospective",
        body: "Sharing notes ahead of Friday screening.",
        containsSpoilers: false,
      })
      .expect(201);

    const outing = await request(app)
      .post("/v1/outings")
      .set("Authorization", `Bearer ${t1}`)
      .send({
        clubId: club.body.id,
        name: "Sunday Screening",
        venueShortlist: ["Amirani", "Cavea East Point"],
        proposedDates: ["2026-12-06"],
        legalWatchMode: "IN_THEATER",
      })
      .expect(201);

    const poll = await request(app)
      .post(`/v1/outings/${outing.body.id}/polls`)
      .set("Authorization", `Bearer ${t1}`)
      .send({
        question: "Pick cinema",
        kind: "VENUE",
        options: ["Amirani", "Cavea East Point"],
      })
      .expect(201);

    const voted = await request(app)
      .post(`/v1/outings/${outing.body.id}/polls/${poll.body.id}/vote`)
      .set("Authorization", `Bearer ${t2}`)
      .send({ optionIndex: 1 })
      .expect(200);
    expect(voted.body.options[1].votes).toBe(1);

    const confirmed = await request(app)
      .post(`/v1/outings/${outing.body.id}/confirm`)
      .set("Authorization", `Bearer ${t1}`)
      .send({
        confirmedDate: "2026-12-06T18:30:00.000Z",
        confirmedVenue: "Cavea East Point",
      })
      .expect(200);
    expect(confirmed.body.status).toBe("CONFIRMED");

    const milestones = await request(app)
      .get("/v1/me/milestones")
      .set("Authorization", `Bearer ${t1}`)
      .expect(200);
    expect(
      (milestones.body.badges as Array<{ code: string; earned: boolean }>).find(
        (b) => b.code === "FILM_CLUB_MEMBER",
      )?.earned,
    ).toBe(true);
  });
});
