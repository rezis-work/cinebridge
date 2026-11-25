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

describe("CineBridge Phase 2 Catalog PostgreSQL integration (pg_trgm + idempotent sync)", () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof createExpressApp>;
  let adminUserId = "";
  let adminToken = "";

  beforeAll(async () => {
    const env = parseApiEnv({
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      DATABASE_URL,
      REDIS_URL: process.env.REDIS_URL ?? "redis://localhost:6380",
      CORS_ORIGINS: "http://localhost:3000",
      SESSION_TOKEN_PEPPER: "catalog-pg-integration-pepper-32chars",
      ADMIN_REQUIRE_MFA: "false",
      COMMERCIAL_MODE: "false",
    });

    prisma = createPrismaClient(env.DATABASE_URL);
    await prisma.$connect();
    // Ensure a clean catalog slate regardless of prior integration test order
    await prisma.syncJob.deleteMany({});
    await prisma.providerUsage.deleteMany({});
    await prisma.fieldProvenance.deleteMany({});
    await prisma.title.deleteMany({});
    await prisma.person.deleteMany({});
    await prisma.genre.deleteMany({});

    const tmdbFetch: FetchLike = async (url) => {
      const target = String(url);
      if (target.includes("/trending/movie/week")) {
        return jsonRes({
          results: [TMDB_FIXTURES.interstellarDetail, ...TMDB_FIXTURES.trendingMovies.results.slice(1)],
        });
      }
      return jsonRes({}, 404);
    };

    const tvmazeFetch: FetchLike = async (url) => {
      const target = String(url);
      if (target.includes("/schedule")) return jsonRes(TVMAZE_FIXTURES.schedule);
      if (target.includes("/search/shows")) return jsonRes([{ show: TVMAZE_FIXTURES.darkDetail }]);
      return jsonRes({}, 404);
    };

    const { container, pino } = createApiContainer(env, {
      prisma,
      cacheService: new InMemoryCacheService(),
      movieProviders: [new TmdbMovieMetadataProvider({ apiKey: "pg-test-key", fetchFn: tmdbFetch })],
      tvProviders: [new TvMazeProvider({ fetchFn: tvmazeFetch })],
    });

    app = createExpressApp(container, env, pino);

    const suffix = randomUUID().slice(0, 8);
    const signup = await request(app).post("/v1/auth/signup").send({
      email: `cat-admin-${suffix}@cinebridge.test`,
      password: "CatalogAdmin2026!",
      username: `catadm_${suffix}`,
      displayName: "Catalog Admin",
    });
    adminUserId = signup.body.user.id as string;
    adminToken = signup.body.session.accessToken as string;
    await prisma.user.update({ where: { id: adminUserId }, data: { role: "ADMIN" } });
  });

  afterAll(async () => {
    // Clean up test records
    await prisma.syncJob.deleteMany({});
    await prisma.providerUsage.deleteMany({});
    await prisma.fieldProvenance.deleteMany({});
    await prisma.title.deleteMany({});
    await prisma.person.deleteMany({});
    await prisma.genre.deleteMany({});
    if (adminUserId) {
      await prisma.outboxEvent.deleteMany({ where: { aggregateId: adminUserId } });
      await prisma.user.deleteMany({ where: { id: adminUserId } });
    }
    await prisma.$disconnect();
  });

  it("creates zero duplicate titles/people/episodes on repeat sync and supports pg_trgm typo-tolerant faceted search", async () => {
    // Sync TMDB twice
    const tmdbRun1 = await request(app)
      .post("/v1/admin/sync")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ providerId: "tmdb", mode: "trending", limit: 10 });
    expect(tmdbRun1.status).toBe(200);
    expect(tmdbRun1.body.itemsCreated).toBe(3);

    const tmdbRun2 = await request(app)
      .post("/v1/admin/sync")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ providerId: "tmdb", mode: "trending", limit: 10 });
    expect(tmdbRun2.status).toBe(200);
    expect(tmdbRun2.body.itemsCreated).toBe(0);
    expect(tmdbRun2.body.itemsUpdated).toBe(3);

    // Sync TVmaze search (Dark with 2 episodes & 1 cast member) twice
    const tvRun1 = await request(app)
      .post("/v1/admin/sync")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ providerId: "tvmaze", mode: "search", query: "Dark", limit: 5 });
    expect(tvRun1.status).toBe(200);
    expect(tvRun1.body.itemsCreated).toBe(1);

    const tvRun2 = await request(app)
      .post("/v1/admin/sync")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ providerId: "tvmaze", mode: "search", query: "Dark", limit: 5 });
    expect(tvRun2.status).toBe(200);
    expect(tvRun2.body.itemsCreated).toBe(0);
    expect(tvRun2.body.itemsUpdated).toBe(1);

    // Assert exact DB row counts (no duplicate titles, people, or episodes!)
    const [titleCount, personCount, episodeCount, provenanceCount] = await Promise.all([
      prisma.title.count(),
      prisma.person.count(),
      prisma.episode.count(),
      prisma.fieldProvenance.count(),
    ]);
    expect(titleCount).toBe(4); // Interstellar, Dune 2021, Dune 1984, Dark
    expect(personCount).toBe(4); // McConaughey, Hathaway, Nolan, Louis Hofmann
    expect(episodeCount).toBe(2); // Dark S1E1 & S1E2
    expect(provenanceCount).toBeGreaterThan(0);

    // Typo-tolerant pg_trgm search ("Interstelar" -> "Interstellar")
    const typoSearch = await request(app).get("/v1/catalog/titles?q=Interstelar");
    expect(typoSearch.status).toBe(200);
    expect(typoSearch.body.items).toHaveLength(1);
    expect(typoSearch.body.items[0].canonicalTitle).toBe("Interstellar");

    // Faceted search: movies released >= 2020 with genre Science Fiction
    const faceted = await request(app).get(
      "/v1/catalog/titles?type=MOVIE&yearFrom=2020&genre=Science%20Fiction",
    );
    expect(faceted.status).toBe(200);
    expect(faceted.body.items).toHaveLength(1);
    expect(faceted.body.items[0].canonicalTitle).toBe("Dune");
    expect(faceted.body.items[0].releaseYear).toBe(2021);

    // Verify full detail including credits, Georgian release certification, and provenance
    const interstellarId = typoSearch.body.items[0].id as string;
    const detail = await request(app).get(`/v1/catalog/titles/${interstellarId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.credits.some((c: { person: { canonicalName: string } }) => c.person.canonicalName === "Christopher Nolan")).toBe(true);
    expect(detail.body.releases.some((r: { countryCode: string; certification: string }) => r.countryCode === "GE" && r.certification === "12+")).toBe(true);
    expect(detail.body.provenance.every((p: { redistributable: boolean }) => p.redistributable === false)).toBe(true);
  });
});
