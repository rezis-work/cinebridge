import "reflect-metadata";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseApiEnv } from "@cinebridge/config";
import { createPrismaClient, type PrismaClient } from "@cinebridge/db";
import {
  GroundedLocalAIProvider,
  InMemoryVectorStoreProvider,
  TMDB_FIXTURES,
  TmdbMovieMetadataProvider,
  type FetchLike,
} from "@cinebridge/integrations";
import {
  FakeClock,
  InMemoryCacheService,
  InMemoryDeveloperWebhookDispatcher,
  InMemoryStorageProvider,
} from "@cinebridge/testing";
import { createExpressApp } from "./app.js";
import { createApiContainer } from "./container.js";

const DATABASE_URL =
  process.env.DATABASE_URL ??
  "postgresql://cinebridge:cinebridge_dev@localhost:5433/cinebridge?schema=public";

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("CineBridge Phase 9 Developer Platform PostgreSQL integration", () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof createExpressApp>;
  const createdUserIds: string[] = [];
  let titleId = "";

  beforeAll(async () => {
    const env = parseApiEnv({
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      DATABASE_URL,
      REDIS_URL: process.env.REDIS_URL ?? "redis://localhost:6380",
      CORS_ORIGINS: "http://localhost:3000",
      SESSION_TOKEN_PEPPER: "phase9-pg-integration-pepper-32chars",
      ADMIN_REQUIRE_MFA: "false",
      COMMERCIAL_MODE: "false",
    });

    prisma = createPrismaClient(env.DATABASE_URL);
    await prisma.$connect();

    const tmdbFetch: FetchLike = async (url) => {
      if (String(url).includes("/trending/movie/week")) {
        return jsonRes({ results: [TMDB_FIXTURES.interstellarDetail] });
      }
      return jsonRes({}, 404);
    };

    const { container, pino } = createApiContainer(env, {
      prisma,
      cacheService: new InMemoryCacheService(),
      storageProvider: new InMemoryStorageProvider(new FakeClock()),
      aiProvider: new GroundedLocalAIProvider(),
      vectorStoreProvider: new InMemoryVectorStoreProvider(),
      developerWebhookDispatcher: new InMemoryDeveloperWebhookDispatcher(),
      movieProviders: [new TmdbMovieMetadataProvider({ apiKey: "pg-p9-key", fetchFn: tmdbFetch })],
      tvProviders: [],
    });
    app = createExpressApp(container, env, pino);

    const suffix = randomUUID().slice(0, 8);
    const adminRes = await request(app).post("/v1/auth/signup").send({
      email: `p9-adm-${suffix}@cinebridge.test`,
      password: "DevAdminPassword2026!",
      username: `p9adm_${suffix}`,
      displayName: "P9 Admin",
    });
    const adminId = adminRes.body.user.id as string;
    createdUserIds.push(adminId);
    await prisma.user.update({ where: { id: adminId }, data: { role: "ADMIN" } });

    await request(app)
      .post("/v1/admin/sync")
      .set("Authorization", `Bearer ${adminRes.body.session.accessToken}`)
      .send({ providerId: "tmdb", mode: "trending", limit: 5 });

    const titles = (await request(app).get("/v1/catalog/titles?limit=5")).body.items as Array<{
      id: string;
    }>;
    titleId = titles[0]!.id;
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.developerAccount.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.auditEvent.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  });

  it("persists hashed API keys, usage metering, webhook deliveries, and strips non-redistributable fields from PostgreSQL", async () => {
    const suffix = randomUUID().slice(0, 8);
    const userRes = await request(app).post("/v1/auth/signup").send({
      email: `p9-dev-${suffix}@cinebridge.test`,
      password: "DevPassword2026!",
      username: `p9dev_${suffix}`,
      displayName: "PG Dev",
    });
    const userId = userRes.body.user.id as string;
    const token = userRes.body.session.accessToken as string;
    createdUserIds.push(userId);

    await request(app)
      .post("/v1/developer/account")
      .set("Authorization", `Bearer ${token}`)
      .send({ organizationName: `PG Dev Org ${suffix}` })
      .expect(201);

    const keyRes = await request(app)
      .post("/v1/developer/keys")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "PG Key", scopes: ["catalog:read"] })
      .expect(201);
    const plaintextKey = keyRes.body.plaintextKey as string;

    const dbKey = await prisma.apiKey.findUnique({ where: { id: keyRes.body.apiKey.id } });
    expect(dbKey?.keyHash).toHaveLength(64);
    expect(dbKey?.keyHash).not.toContain(plaintextKey);

    const titleRes = await request(app)
      .get(`/v1/developer/catalog/titles/${titleId}`)
      .set("X-API-Key", plaintextKey)
      .expect(200);

    // Strictly zero TMDB restricted fields leak from Postgres
    expect(titleRes.body.overview).toBeNull();
    expect(titleRes.body.posterUrl).toBeNull();
    expect(titleRes.body.rights.redistributableOnly).toBe(true);

    // Verify usage recorded in Postgres
    const usageRes = await request(app)
      .get("/v1/developer/usage")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    expect(usageRes.body.totalRequests).toBe(1);

    // Webhook registration + test delivery persisted in Postgres
    const wh = await request(app)
      .post("/v1/developer/webhooks")
      .set("Authorization", `Bearer ${token}`)
      .send({
        url: "https://pg-webhook.example/hook",
        events: ["developer.webhook.test"],
      })
      .expect(201);

    const delivery = await request(app)
      .post(`/v1/developer/webhooks/${wh.body.endpoint.id}/test`)
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    expect(delivery.body.status).toBe("DELIVERED");
  });
});
