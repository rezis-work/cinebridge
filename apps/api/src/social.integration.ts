import "reflect-metadata";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseApiEnv } from "@cinebridge/config";
import { createPrismaClient, type PrismaClient } from "@cinebridge/db";
import {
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

describe("CineBridge Phase 6 Social & Moderation PostgreSQL integration", () => {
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
      SESSION_TOKEN_PEPPER: "social-pg-integration-pepper-32chars",
      ADMIN_REQUIRE_MFA: "false",
      COMMERCIAL_MODE: "false",
    });

    prisma = createPrismaClient(env.DATABASE_URL);
    await prisma.$connect();

    const tmdbFetch: FetchLike = async (url) => {
      if (String(url).includes("/trending/movie/week")) {
        return jsonRes(TMDB_FIXTURES.trendingMovies);
      }
      return jsonRes({}, 404);
    };

    const { container, pino } = createApiContainer(env, {
      prisma,
      cacheService: new InMemoryCacheService(),
      storageProvider: new InMemoryStorageProvider(new FakeClock()),
      movieProviders: [new TmdbMovieMetadataProvider({ apiKey: "pg-soc-key", fetchFn: tmdbFetch })],
      tvProviders: [],
    });
    app = createExpressApp(container, env, pino);

    const suffix = randomUUID().slice(0, 8);
    const adminRes = await request(app).post("/v1/auth/signup").send({
      email: `soc-adm-${suffix}@cinebridge.test`,
      password: "SocialAdminPassword2026!",
      username: `sadm_${suffix}`,
      displayName: "Social Admin",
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
      await prisma.moderationAction.deleteMany({
        where: { moderatorUserId: { in: createdUserIds } },
      });
      await prisma.report.deleteMany({
        where: { reporterUserId: { in: createdUserIds } },
      });
      await prisma.notification.deleteMany({
        where: { recipientUserId: { in: createdUserIds } },
      });
      await prisma.reaction.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.comment.deleteMany({
        where: { authorId: { in: createdUserIds } },
      });
      await prisma.post.deleteMany({
        where: { authorId: { in: createdUserIds } },
      });
      await prisma.review.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.userBlock.deleteMany({
        where: {
          OR: [{ blockerId: { in: createdUserIds } }, { blockedId: { in: createdUserIds } }],
        },
      });
      await prisma.userMute.deleteMany({
        where: {
          OR: [{ muterId: { in: createdUserIds } }, { mutedId: { in: createdUserIds } }],
        },
      });
      await prisma.follow.deleteMany({
        where: {
          OR: [{ followerId: { in: createdUserIds } }, { followingId: { in: createdUserIds } }],
        },
      });
      await prisma.auditEvent.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  });

  it("persists follows, spoiler reviews, posts, comments, notifications, and moderation removal in PostgreSQL", async () => {
    const suffix = randomUUID().slice(0, 8);
    const aliceRes = await request(app).post("/v1/auth/signup").send({
      email: `alice-soc-${suffix}@cinebridge.test`,
      password: "SocialPassword2026!",
      username: `asoc_${suffix}`,
      displayName: "Alice",
    });
    const bobRes = await request(app).post("/v1/auth/signup").send({
      email: `bob-soc-${suffix}@cinebridge.test`,
      password: "SocialPassword2026!",
      username: `bsoc_${suffix}`,
      displayName: "Bob",
    });
    const modRes = await request(app).post("/v1/auth/signup").send({
      email: `mod-soc-${suffix}@cinebridge.test`,
      password: "SocialPassword2026!",
      username: `msoc_${suffix}`,
      displayName: "Mod",
    });

    const aliceId = aliceRes.body.user.id as string;
    const bobId = bobRes.body.user.id as string;
    const modId = modRes.body.user.id as string;
    createdUserIds.push(aliceId, bobId, modId);
    await prisma.user.update({ where: { id: modId }, data: { role: "MODERATOR" } });

    const aliceToken = aliceRes.body.session.accessToken as string;
    const bobToken = bobRes.body.session.accessToken as string;
    const modToken = modRes.body.session.accessToken as string;

    // Follow + spoiler review
    await request(app)
      .post(`/v1/social/follow/${bobId}`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .expect(204);

    const review = await request(app)
      .put(`/v1/social/titles/${titleId}/reviews`)
      .set("Authorization", `Bearer ${bobToken}`)
      .send({
        body: "Incredible sound design and unforgettable finale.",
        containsSpoilers: true,
        screeningContext: "Dolby Atmos",
      })
      .expect(200);
    expect(review.body.containsSpoilers).toBe(true);

    // Post + comment + like
    const post = await request(app)
      .post("/v1/social/posts")
      .set("Authorization", `Bearer ${bobToken}`)
      .send({
        kind: "RECOMMENDATION",
        titleId,
        body: "Postgres persisted recommendation post",
        containsSpoilers: false,
      })
      .expect(201);

    await request(app)
      .post(`/v1/social/posts/${post.body.id}/comments`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ body: "Totally agree!" })
      .expect(201);

    await request(app)
      .post("/v1/social/reactions")
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ targetType: "POST", targetId: post.body.id, kind: "LIKE" })
      .expect(201);

    // Verify feed reflects likes & comments counts from Postgres
    const feed = await request(app)
      .get("/v1/social/feed?scope=following")
      .set("Authorization", `Bearer ${aliceToken}`)
      .expect(200);
    const found = (
      feed.body.items as Array<{ id: string; likesCount: number; commentsCount: number }>
    ).find((p) => p.id === post.body.id);
    expect(found?.likesCount).toBe(1);
    expect(found?.commentsCount).toBe(1);

    // Report + Moderator REMOVE_CONTENT removes post from feed and logs ModerationAction + Notification
    const report = await request(app)
      .post("/v1/social/reports")
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({
        targetType: "POST",
        targetId: post.body.id,
        reason: "SPAM",
        details: "Testing moderation persistence",
      })
      .expect(201);

    await request(app)
      .post(`/v1/admin/moderation/reports/${report.body.id}/resolve`)
      .set("Authorization", `Bearer ${modToken}`)
      .send({ action: "REMOVE_CONTENT", reason: "Removed in PG integration test" })
      .expect(200);

    const feedAfter = await request(app)
      .get("/v1/social/feed?scope=following")
      .set("Authorization", `Bearer ${aliceToken}`)
      .expect(200);
    expect(
      (feedAfter.body.items as Array<{ id: string }>).some((p) => p.id === post.body.id),
    ).toBe(false);

    const dbNotifs = await prisma.notification.findMany({
      where: { recipientUserId: bobId },
    });
    expect(dbNotifs.some((n) => n.kind === "NEW_FOLLOWER")).toBe(true);
    expect(dbNotifs.some((n) => n.kind === "POST_COMMENT")).toBe(true);
    expect(dbNotifs.some((n) => n.kind === "MODERATION_UPDATE")).toBe(true);
  });
});
