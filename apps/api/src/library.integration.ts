import "reflect-metadata";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseApiEnv } from "@cinebridge/config";
import { createPrismaClient, type PrismaClient } from "@cinebridge/db";
import {
  TMDB_FIXTURES,
  TmdbMovieMetadataProvider,
  TVMAZE_FIXTURES,
  TvMazeProvider,
  type FetchLike,
} from "@cinebridge/integrations";
import { InMemoryCacheService } from "@cinebridge/testing";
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

describe("CineBridge Phase 3 Personal Library & Collections PostgreSQL integration", () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof createExpressApp>;
  const createdUserIds: string[] = [];
  let interstellarId = "";
  let dune2021Id = "";
  let darkId = "";

  beforeAll(async () => {
    const env = parseApiEnv({
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      DATABASE_URL,
      REDIS_URL: process.env.REDIS_URL ?? "redis://localhost:6380",
      CORS_ORIGINS: "http://localhost:3000",
      SESSION_TOKEN_PEPPER: "library-pg-integration-pepper-32chars",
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
    const tvmazeFetch: FetchLike = async (url) => {
      if (String(url).includes("/search/shows")) return jsonRes([{ show: TVMAZE_FIXTURES.darkDetail }]);
      return jsonRes({}, 404);
    };

    const { container, pino } = createApiContainer(env, {
      prisma,
      cacheService: new InMemoryCacheService(),
      movieProviders: [new TmdbMovieMetadataProvider({ apiKey: "pg-lib-key", fetchFn: tmdbFetch })],
      tvProviders: [new TvMazeProvider({ fetchFn: tvmazeFetch })],
    });
    app = createExpressApp(container, env, pino);

    const suffix = randomUUID().slice(0, 8);
    const adminSignup = await request(app).post("/v1/auth/signup").send({
      email: `lib-admin-${suffix}@cinebridge.test`,
      password: "LibAdminPassword2026!",
      username: `libadm_${suffix}`,
      displayName: "Lib Admin",
    });
    const adminId = adminSignup.body.user.id as string;
    const adminToken = adminSignup.body.session.accessToken as string;
    createdUserIds.push(adminId);
    await prisma.user.update({ where: { id: adminId }, data: { role: "ADMIN" } });

    await request(app)
      .post("/v1/admin/sync")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ providerId: "tmdb", mode: "trending", limit: 10 });
    await request(app)
      .post("/v1/admin/sync")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ providerId: "tvmaze", mode: "search", query: "Dark", limit: 5 });

    const titles = (await request(app).get("/v1/catalog/titles?limit=20")).body.items as Array<{
      id: string;
      canonicalTitle: string;
      releaseYear: number;
    }>;
    interstellarId = titles.find((t) => t.canonicalTitle === "Interstellar")!.id;
    dune2021Id = titles.find((t) => t.canonicalTitle === "Dune" && t.releaseYear === 2021)!.id;
    darkId = titles.find((t) => t.canonicalTitle === "Dark")!.id;
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.outboxEvent.deleteMany({ where: { aggregateId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.syncJob.deleteMany({});
    await prisma.providerUsage.deleteMany({});
    await prisma.fieldProvenance.deleteMany({});
    await prisma.title.deleteMany({});
    await prisma.person.deleteMany({});
    await prisma.genre.deleteMany({});
    await prisma.$disconnect();
  });

  it("persists watch history, ratings, episode check-ins, collections, reordering, sharing & IDOR isolation in PostgreSQL", async () => {
    const suffix = randomUUID().slice(0, 8);
    const ownerRes = await request(app).post("/v1/auth/signup").send({
      email: `owner-${suffix}@cinebridge.test`,
      password: "OwnerPassword2026!",
      username: `own_${suffix}`,
      displayName: "Owner",
    });
    const viewerRes = await request(app).post("/v1/auth/signup").send({
      email: `viewer-${suffix}@cinebridge.test`,
      password: "ViewerPassword2026!",
      username: `vwr_${suffix}`,
      displayName: "Viewer",
    });
    createdUserIds.push(ownerRes.body.user.id as string, viewerRes.body.user.id as string);
    const ownerToken = ownerRes.body.session.accessToken as string;
    const viewerToken = viewerRes.body.session.accessToken as string;

    // Watch entry + rating + episode check-in in Postgres
    await request(app)
      .put(`/v1/me/watch-history/${interstellarId}`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ status: "WATCHED", isFavorite: true, watchedAt: "2026-06-15T20:00:00.000Z" });
    await request(app)
      .put(`/v1/me/ratings/${interstellarId}`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ score: 5.0 });

    const seasons = (await request(app).get(`/v1/series/${darkId}/seasons`)).body.seasons;
    const ep1Id = seasons[0].episodes[0].id as string;
    const epCheckIn = await request(app)
      .post(`/v1/series/${darkId}/episodes/${ep1Id}/check-in`)
      .set("Authorization", `Bearer ${ownerToken}`);
    expect(epCheckIn.status).toBe(200);
    expect(epCheckIn.body.watchedEpisodes).toBe(1);

    // Create collection, add items, reorder, invite viewer, share link, then switch to PRIVATE
    const col = await request(app)
      .post("/v1/collections")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        name: "Sci-Fi Masterpieces",
        type: "MANUAL",
        visibility: "UNLISTED",
        tags: ["scifi", "imax"],
      });
    expect(col.status).toBe(201);
    const colId = col.body.id as string;

    const item1 = await request(app)
      .post(`/v1/collections/${colId}/items`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ targetType: "TITLE", titleId: interstellarId, note: "Best score" });
    const item2 = await request(app)
      .post(`/v1/collections/${colId}/items`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ targetType: "TITLE", titleId: dune2021Id, note: "Best sound" });
    expect(item1.status).toBe(201);
    expect(item2.status).toBe(201);

    const reorder = await request(app)
      .put(`/v1/collections/${colId}/items/reorder`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ itemIds: [item2.body.id, item1.body.id] });
    expect(reorder.status).toBe(200);
    expect(reorder.body.items[0].titleId).toBe(dune2021Id);

    // Generate share link -> verify stored as hash in Postgres, never raw token!
    const share = await request(app)
      .post(`/v1/collections/${colId}/share-link`)
      .set("Authorization", `Bearer ${ownerToken}`);
    expect(share.status).toBe(200);
    const rawShareToken = share.body.shareToken as string;
    const dbCol = await prisma.collection.findUnique({ where: { id: colId } });
    expect(dbCol?.shareTokenHash).toBeTruthy();
    expect(dbCol?.shareTokenHash).not.toBe(rawShareToken);

    // Anonymous read via share token succeeds
    const sharedView = await request(app).get(`/v1/collections/shared/${rawShareToken}`);
    expect(sharedView.status).toBe(200);
    expect(sharedView.body.items).toHaveLength(2);

    // Invite viewer -> accept -> switch to PRIVATE -> both viewer & share link immediately blocked!
    await request(app)
      .post(`/v1/collections/${colId}/members`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ userId: viewerRes.body.user.id, role: "VIEWER" });
    await request(app)
      .post(`/v1/collections/${colId}/members/respond`)
      .set("Authorization", `Bearer ${viewerToken}`)
      .send({ accept: true });

    expect(
      (
        await request(app)
          .get(`/v1/collections/${colId}`)
          .set("Authorization", `Bearer ${viewerToken}`)
      ).status,
    ).toBe(200);

    await request(app)
      .patch(`/v1/collections/${colId}`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ visibility: "PRIVATE" });

    expect(
      (
        await request(app)
          .get(`/v1/collections/${colId}`)
          .set("Authorization", `Bearer ${viewerToken}`)
      ).status,
    ).toBe(404);
    expect((await request(app).get(`/v1/collections/shared/${rawShareToken}`)).status).toBe(404);

    // Owner still has both reordered items intact in PostgreSQL
    const ownerView = await request(app)
      .get(`/v1/collections/${colId}`)
      .set("Authorization", `Bearer ${ownerToken}`);
    expect(ownerView.status).toBe(200);
    expect(ownerView.body.items).toHaveLength(2);
    expect(ownerView.body.items[0].note).toBe("Best sound");
  });
});
