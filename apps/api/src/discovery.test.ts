import "reflect-metadata";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { parseApiEnv } from "@cinebridge/config";
import {
  TMDB_FIXTURES,
  TmdbMovieMetadataProvider,
  WatchmodeAvailabilityProvider,
  YouTubeTrailerProvider,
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

async function createDiscoveryHarness(opts?: { failAvailability?: boolean; failTrailers?: boolean }) {
  const env = parseApiEnv({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    DATABASE_URL: "postgresql://unused:unused@localhost:5433/unused",
    REDIS_URL: "redis://localhost:6380",
    CORS_ORIGINS: "http://localhost:3000",
    SESSION_TOKEN_PEPPER: "discovery-test-pepper-at-least-16-chars",
    ADMIN_REQUIRE_MFA: "false",
    COMMERCIAL_MODE: "false",
  });

  const clock = new FakeClock(new Date("2026-11-25T10:00:00.000Z"));
  const outboxRepo = new InMemoryOutboxEventRepository();
  const userRepo = new InMemoryUserRepository(outboxRepo);
  const sessionRepo = new InMemorySessionRepository();
  const auditRepo = new InMemoryAuditEventRepository();
  const catalogRepo = new InMemoryCatalogRepository();
  const providerOpsRepo = new InMemoryProviderOpsRepository();
  const discoveryRepo = new InMemoryDiscoveryRepository();

  const tmdbFetch: FetchLike = async () =>
    jsonRes({ results: [TMDB_FIXTURES.interstellarDetail] });

  const wmFetch: FetchLike = async () => {
    if (opts?.failAvailability) return jsonRes({ error: "Service unavailable" }, 503);
    return jsonRes([
      {
        name: "Netflix",
        type: "sub",
        region: "GE",
        web_url: "https://www.netflix.com/title/70305903",
        format: "4K",
      },
      {
        name: "Apple TV",
        type: "rent",
        region: "GE",
        web_url: "https://tv.apple.com/movie/interstellar",
        format: "HD",
        price: 3.99,
      },
    ]);
  };

  const ytFetch: FetchLike = async () => {
    if (opts?.failTrailers) return jsonRes({ error: "Quota exceeded" }, 429);
    return jsonRes({
      items: [
        {
          id: { videoId: "zSWdZVtXT7E" },
          snippet: {
            title: "Interstellar - Official Trailer",
            channelTitle: "Warner Bros.",
          },
        },
      ],
    });
  };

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
    discoveryRepository: discoveryRepo,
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
    cacheService: new InMemoryCacheService(),
    movieProviders: [new TmdbMovieMetadataProvider({ apiKey: "k", fetchFn: tmdbFetch })],
    tvProviders: [],
    availabilityProviders: [
      new WatchmodeAvailabilityProvider({
        apiKey: "wm",
        fetchFn: wmFetch,
        resilience: { maxRetries: 0, sleep: async () => undefined },
      }),
    ],
    trailerProviders: [
      new YouTubeTrailerProvider({
        apiKey: "yt",
        fetchFn: ytFetch,
        resilience: { maxRetries: 0, sleep: async () => undefined },
      }),
    ],
    passwordHasher: new FastPasswordHasher(),
    tokenService: new InMemoryTokenService(env.SESSION_TOKEN_PEPPER),
    clock,
    logger: new SilentLogger(),
    healthChecker: new InMemoryHealthChecker(),
  });

  const app = createExpressApp(container, env, pino);

  const admin = await request(app).post("/v1/auth/signup").send({
    email: "disc-admin@cinebridge.test",
    password: "DiscAdminPassword2026!",
    username: "disc_admin",
    displayName: "Admin",
  });
  userRepo.setRole(admin.body.user.id as string, "ADMIN", true);
  await request(app)
    .post("/v1/admin/sync")
    .set("Authorization", `Bearer ${admin.body.session.accessToken}`)
    .send({ providerId: "tmdb", mode: "trending", limit: 5 });

  const titleId = (await request(app).get("/v1/catalog/titles")).body.items[0].id as string;
  return { app, titleId, userToken: admin.body.session.accessToken as string };
}

describe("Phase 5: Availability, Trailers, User Subscription Matching & Outage Fallback", () => {
  it("returns country-aware offers highlighting user subscriptions and official YouTube embed trailers", async () => {
    const { app, titleId, userToken } = await createDiscoveryHarness();

    // User saves Netflix as a selected streaming subscription in Georgia
    const prefRes = await request(app)
      .patch("/v1/me/preferences")
      .set("Authorization", `Bearer ${userToken}`)
      .send({
        countryCode: "GE",
        currencyCode: "GEL",
        selectedStreamingServices: ["netflix"],
      });
    expect(prefRes.status).toBe(200);
    expect(prefRes.body.preference.selectedStreamingServices).toEqual(["netflix"]);

    const avail = await request(app)
      .get(`/v1/catalog/titles/${titleId}/availability?country=GE`)
      .set("Authorization", `Bearer ${userToken}`);
    expect(avail.status).toBe(200);
    expect(avail.body.countryCode).toBe("GE");
    expect(avail.body.offers).toHaveLength(2);
    expect(avail.body.lastCheckedAt).toBeTruthy();
    expect(avail.body.attributions.some((a: string) => a.includes("Watchmode"))).toBe(true);

    const netflixOffer = (avail.body.offers as Array<{ service: { providerKey: string }; matchesUserSubscription: boolean }>).find(
      (o) => o.service.providerKey === "netflix",
    );
    expect(netflixOffer?.matchesUserSubscription).toBe(true);

    const trailers = await request(app).get(`/v1/catalog/titles/${titleId}/trailers`);
    expect(trailers.status).toBe(200);
    expect(trailers.body.trailers).toHaveLength(1);
    expect(trailers.body.trailers[0].embedUrl).toContain("youtube-nocookie.com/embed/zSWdZVtXT7E");
  });

  it("degrades gracefully with degradedSources labels during availability & trailer provider outages", async () => {
    const { app, titleId } = await createDiscoveryHarness({
      failAvailability: true,
      failTrailers: true,
    });

    const avail = await request(app).get(`/v1/catalog/titles/${titleId}/availability?country=GE`);
    expect(avail.status).toBe(200);
    expect(avail.body.offers).toEqual([]);
    expect(avail.body.degradedSources).toHaveLength(1);
    expect(avail.body.degradedSources[0].providerId).toBe("watchmode");

    const trailers = await request(app).get(`/v1/catalog/titles/${titleId}/trailers`);
    expect(trailers.status).toBe(200);
    expect(trailers.body.trailers).toEqual([]);
    expect(trailers.body.degradedSources).toHaveLength(1);
    expect(trailers.body.degradedSources[0].providerId).toBe("youtube");
  });
});
