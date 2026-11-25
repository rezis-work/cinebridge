import "reflect-metadata";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { parseApiEnv } from "@cinebridge/config";
import {
  TMDB_FIXTURES,
  TmdbMovieMetadataProvider,
  TVMAZE_FIXTURES,
  TvMazeProvider,
  type FetchLike,
} from "@cinebridge/integrations";
import {
  FakeClock,
  FastPasswordHasher,
  InMemoryAIRepository,
  InMemoryAuditEventRepository,
  InMemoryBillingRepository,
  InMemoryCacheService,
  InMemoryCatalogRepository,
  InMemoryCollectionRepository,
  InMemoryCommunityRepository,
  InMemoryDeveloperRepository,
  InMemoryDiaryRepository,
  InMemoryDiscoveryRepository,
  InMemoryHealthChecker,
  InMemoryOutboxEventRepository,
  InMemoryPartnerBookingRepository,
  InMemoryPersonalLibraryRepository,
  InMemoryProviderOpsRepository,
  InMemorySessionRepository,
  InMemorySocialRepository,
  InMemoryStorageProvider,
  InMemoryTokenService,
  InMemoryUserRepository,
  SilentLogger,
} from "@cinebridge/testing";
import { createExpressApp } from "./app.js";
import { createApiContainer } from "./container.js";

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function createCatalogHarness(opts?: {
  commercialMode?: boolean;
  failTmdb?: boolean;
  failTvMaze?: boolean;
}) {
  const env = parseApiEnv({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    DATABASE_URL: "postgresql://unused:unused@localhost:5433/unused",
    REDIS_URL: "redis://localhost:6380",
    CORS_ORIGINS: "http://localhost:3000",
    SESSION_TOKEN_PEPPER: "catalog-test-pepper-at-least-16-chars",
    ADMIN_REQUIRE_MFA: "false",
    COMMERCIAL_MODE: opts?.commercialMode ? "true" : "false",
  });

  const tmdbFetch: FetchLike = async (url) => {
    if (opts?.failTmdb) return jsonRes({ status_message: "TMDB Down" }, 503);
    const target = String(url);
    if (target.includes("/trending/movie/week") || target.includes("/search/movie")) {
      return jsonRes(TMDB_FIXTURES.trendingMovies);
    }
    if (target.includes("/movie/157336")) {
      return jsonRes(TMDB_FIXTURES.interstellarDetail);
    }
    return jsonRes({}, 404);
  };

  const tvmazeFetch: FetchLike = async (url) => {
    if (opts?.failTvMaze) return jsonRes({ message: "TVmaze Down" }, 503);
    const target = String(url);
    if (target.includes("/schedule")) return jsonRes(TVMAZE_FIXTURES.schedule);
    if (target.includes("/search/shows")) return jsonRes(TVMAZE_FIXTURES.searchShows);
    if (target.includes("/shows/17861")) return jsonRes(TVMAZE_FIXTURES.darkDetail);
    return jsonRes({}, 404);
  };

  const clock = new FakeClock(new Date("2026-11-24T12:00:00.000Z"));
  const outboxRepo = new InMemoryOutboxEventRepository();
  const userRepo = new InMemoryUserRepository(outboxRepo);
  const sessionRepo = new InMemorySessionRepository();
  const auditRepo = new InMemoryAuditEventRepository();
  const catalogRepo = new InMemoryCatalogRepository();
  const providerOpsRepo = new InMemoryProviderOpsRepository();
  const cacheService = new InMemoryCacheService();

  const tmdb = new TmdbMovieMetadataProvider({
    apiKey: "fixture-tmdb-key",
    fetchFn: tmdbFetch,
    resilience: { maxRetries: 0, failureThreshold: 1, sleep: async () => undefined },
  });
  const tvmaze = new TvMazeProvider({
    fetchFn: tvmazeFetch,
    resilience: { maxRetries: 0, failureThreshold: 1, sleep: async () => undefined },
  });

  const personalLibraryRepo = new InMemoryPersonalLibraryRepository(catalogRepo);
  const collectionRepo = new InMemoryCollectionRepository(catalogRepo, userRepo);

  const { container, pino } = createApiContainer(env, {
    userRepository: userRepo,
    sessionRepository: sessionRepo,
    auditEventRepository: auditRepo,
    catalogRepository: catalogRepo,
    providerOpsRepository: providerOpsRepo,
    personalLibraryRepository: personalLibraryRepo,
    collectionRepository: collectionRepo,
    diaryRepository: new InMemoryDiaryRepository(catalogRepo, userRepo),
    discoveryRepository: new InMemoryDiscoveryRepository(),
    socialRepository: new InMemorySocialRepository(
      userRepo,
      catalogRepo,
      personalLibraryRepo,
      collectionRepo,
    ),
    aiRepository: new InMemoryAIRepository(),
    billingRepository: new InMemoryBillingRepository(),
    partnerBookingRepository: new InMemoryPartnerBookingRepository(),
    developerRepository: new InMemoryDeveloperRepository(catalogRepo),
    communityRepository: new InMemoryCommunityRepository(userRepo),
    storageProvider: new InMemoryStorageProvider(clock),
    cacheService,
    movieProviders: [tmdb],
    tvProviders: [tvmaze],
    passwordHasher: new FastPasswordHasher(),
    tokenService: new InMemoryTokenService(env.SESSION_TOKEN_PEPPER),
    clock,
    logger: new SilentLogger(),
    healthChecker: new InMemoryHealthChecker(),
  });

  const app = createExpressApp(container, env, pino);
  return { app, userRepo, catalogRepo, providerOpsRepo, tmdb, tvmaze };
}

async function createAdminToken(
  app: ReturnType<typeof createExpressApp>,
  userRepo: InMemoryUserRepository,
): Promise<string> {
  const signup = await request(app).post("/v1/auth/signup").send({
    email: "ops@cinebridge.io",
    password: "OpsPassword2026!",
    username: "cb_ops",
    displayName: "Ops Admin",
  });
  userRepo.setRole(signup.body.user.id as string, "ADMIN", true);
  return signup.body.session.accessToken as string;
}

describe("CineBridge Phase 2 Catalog API (InversifyJS @multiInject registry)", () => {
  it("syncs TMDB & TVmaze idempotently with zero duplicates, keeps remakes separate, and serves search/detail/series", async () => {
    const { app, userRepo, catalogRepo } = createCatalogHarness();
    const adminToken = await createAdminToken(app, userRepo);

    // 1. First TMDB sync creates 3 movies (Interstellar, Dune 2021, Dune 1984)
    const sync1 = await request(app)
      .post("/v1/admin/sync")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ providerId: "tmdb", mode: "trending", limit: 10 });
    expect(sync1.status).toBe(200);
    expect(sync1.body.itemsCreated).toBe(3);
    expect(sync1.body.itemsUpdated).toBe(0);

    // 2. Repeat TMDB sync creates ZERO duplicates
    const sync2 = await request(app)
      .post("/v1/admin/sync")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ providerId: "tmdb", mode: "trending", limit: 10 });
    expect(sync2.status).toBe(200);
    expect(sync2.body.itemsCreated).toBe(0);
    expect(sync2.body.itemsUpdated).toBe(3);
    expect(catalogRepo.titles.size).toBe(3);

    // Verify Dune 1984 and Dune 2021 remained distinct canonical titles
    const duneSearch = await request(app).get("/v1/catalog/titles?q=Dune");
    expect(duneSearch.status).toBe(200);
    expect(duneSearch.body.items).toHaveLength(2);
    const years = (duneSearch.body.items as Array<{ releaseYear: number }>)
      .map((t) => t.releaseYear)
      .sort();
    expect(years).toEqual([1984, 2021]);
    expect(duneSearch.body.attributions.some((a: string) => a.includes("TMDB"))).toBe(true);

    // 3. Sync TVmaze schedule (Severance with upcoming episode on 2026-11-28)
    const tvSync = await request(app)
      .post("/v1/admin/sync")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ providerId: "tvmaze", mode: "schedule", limit: 5 });
    expect(tvSync.status).toBe(200);
    expect(tvSync.body.itemsCreated).toBe(1);

    // 4. Faceted filter by type=SERIES returns Severance + seasons + upcoming episode calendar
    const seriesSearch = await request(app).get("/v1/catalog/titles?type=SERIES");
    expect(seriesSearch.status).toBe(200);
    expect(seriesSearch.body.items).toHaveLength(1);
    const severanceId = seriesSearch.body.items[0].id as string;

    const seasonsRes = await request(app).get(`/v1/series/${severanceId}/seasons`);
    expect(seasonsRes.status).toBe(200);
    expect(seasonsRes.body.seasons).toHaveLength(1);
    expect(seasonsRes.body.seasons[0].episodes[0].name).toBe("Hello, Ms. Cobel");

    const upcomingRes = await request(app).get("/v1/series/upcoming-episodes?days=10");
    expect(upcomingRes.status).toBe(200);
    expect(upcomingRes.body.items).toHaveLength(1);
    expect(upcomingRes.body.items[0].series.canonicalTitle).toBe("Severance");

    // 5. Detail & trending & admin provider health
    const detailRes = await request(app).get(`/v1/catalog/titles/${severanceId}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.provenance.every((p: { redistributable: boolean }) => !p.redistributable)).toBe(true);

    const providersRes = await request(app)
      .get("/v1/admin/providers")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(providersRes.status).toBe(200);
    expect(providersRes.body.health).toHaveLength(2);
  });

  it("degrades gracefully to local catalog with degradedSources labels when external provider fails", async () => {
    const { app } = createCatalogHarness({ failTmdb: true });

    const res = await request(app).get("/v1/catalog/titles?q=Dune&includeExternal=true&type=MOVIE");
    expect(res.status).toBe(200);
    expect(res.body.degradedSources).toHaveLength(1);
    expect(res.body.degradedSources[0].providerId).toBe("tmdb");
    expect(res.body.degradedSources[0].staleFallbackUsed).toBe(true);
  });

  it("enforces commercial rights gate when COMMERCIAL_MODE=true", async () => {
    const { app, userRepo } = createCatalogHarness({ commercialMode: true });
    const adminToken = await createAdminToken(app, userRepo);

    const blockedSync = await request(app)
      .post("/v1/admin/sync")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ providerId: "tmdb", mode: "trending", limit: 5 });
    expect(blockedSync.status).toBe(403);
    expect(blockedSync.body.code).toBe("PROVIDER_RIGHTS_BLOCKED");
  });
});
