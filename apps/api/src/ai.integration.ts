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
import { FakeClock, InMemoryCacheService, InMemoryStorageProvider } from "@cinebridge/testing";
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

describe("CineBridge Phase 7 AI Companion + Upstash Vector PostgreSQL integration", () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof createExpressApp>;
  const createdUserIds: string[] = [];
  let adminToken = "";

  beforeAll(async () => {
    const env = parseApiEnv({
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      DATABASE_URL,
      REDIS_URL: process.env.REDIS_URL ?? "redis://localhost:6380",
      CORS_ORIGINS: "http://localhost:3000",
      SESSION_TOKEN_PEPPER: "ai-pg-integration-pepper-32chars",
      ADMIN_REQUIRE_MFA: "false",
      COMMERCIAL_MODE: "false",
    });

    prisma = createPrismaClient(env.DATABASE_URL);
    await prisma.$connect();

    const tmdbFetch: FetchLike = async (url) => {
      if (String(url).includes("/trending/movie/week")) {
        return jsonRes({
          results: [TMDB_FIXTURES.interstellarDetail, ...TMDB_FIXTURES.trendingMovies.results.slice(1)],
        });
      }
      return jsonRes({}, 404);
    };

    const { container, pino } = createApiContainer(env, {
      prisma,
      cacheService: new InMemoryCacheService(),
      storageProvider: new InMemoryStorageProvider(new FakeClock()),
      aiProvider: new GroundedLocalAIProvider(),
      vectorStoreProvider: new InMemoryVectorStoreProvider(),
      movieProviders: [new TmdbMovieMetadataProvider({ apiKey: "pg-ai-key", fetchFn: tmdbFetch })],
      tvProviders: [],
    });
    app = createExpressApp(container, env, pino);

    const suffix = randomUUID().slice(0, 8);
    const adminRes = await request(app).post("/v1/auth/signup").send({
      email: `ai-adm-${suffix}@cinebridge.test`,
      password: "AIAdminPassword2026!",
      username: `aiadm_${suffix}`,
      displayName: "AI Admin",
    });
    const adminId = adminRes.body.user.id as string;
    adminToken = adminRes.body.session.accessToken as string;
    createdUserIds.push(adminId);
    await prisma.user.update({ where: { id: adminId }, data: { role: "ADMIN" } });

    await request(app)
      .post("/v1/admin/sync")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ providerId: "tmdb", mode: "trending", limit: 10 });
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.recommendation.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.aIConversation.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.aIUsageDaily.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.auditEvent.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  });

  it("persists embedding records, consent, grounded conversations, quota usage, and full data purge in PostgreSQL", async () => {
    // Index catalog embeddings (records hashes in embedding_records)
    await prisma.embeddingRecord.deleteMany({});
    const idx1 = await request(app)
      .post("/v1/admin/ai/reindex")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ limit: 50 })
      .expect(200);
    expect(idx1.body.indexed).toBeGreaterThanOrEqual(3);

    const idx2 = await request(app)
      .post("/v1/admin/ai/reindex")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ limit: 50 })
      .expect(200);
    expect(idx2.body.indexed).toBe(0);
    expect(idx2.body.skippedUnchanged).toBe(idx1.body.indexed);

    const suffix = randomUUID().slice(0, 8);
    const userRes = await request(app).post("/v1/auth/signup").send({
      email: `ai-user-${suffix}@cinebridge.test`,
      password: "AIUserPassword2026!",
      username: `aiusr_${suffix}`,
      displayName: "AI Member",
    });
    const userId = userRes.body.user.id as string;
    const token = userRes.body.session.accessToken as string;
    createdUserIds.push(userId);

    // Default consent persisted in preferences
    const consent = await request(app)
      .get("/v1/ai/consent")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    expect(consent.body.aiEnabled).toBe(true);
    expect(consent.body.allowPrivateDiaryContext).toBe(false);
    expect(consent.body.spoilerSafeMode).toBe(true);

    // Grounded chat persists AIConversation, AIMessage, Recommendation, and AIUsageDaily
    const chat = await request(app)
      .post("/v1/ai/chat")
      .set("Authorization", `Bearer ${token}`)
      .send({ message: "Recommend an emotional space sci-fi movie" })
      .expect(200);
    expect(chat.body.recommendations.length).toBeGreaterThan(0);

    const dbConv = await prisma.aIConversation.findUnique({
      where: { id: chat.body.conversationId },
      include: { messages: true, recommendations: true },
    });
    expect(dbConv?.messages.length).toBe(2);
    expect(dbConv?.recommendations.length).toBe(chat.body.recommendations.length);

    const quota = await request(app)
      .get("/v1/ai/quota")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    expect(quota.body.dailyRequestsUsed).toBe(1);

    // Full user AI data deletion removes rows from PostgreSQL
    const purge = await request(app)
      .delete("/v1/ai/data")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    expect(purge.body.conversationsDeleted).toBe(1);

    const remainingConvs = await prisma.aIConversation.count({ where: { userId } });
    const remainingRecs = await prisma.recommendation.count({ where: { userId } });
    expect(remainingConvs).toBe(0);
    expect(remainingRecs).toBe(0);
  });
});
