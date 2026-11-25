import "reflect-metadata";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { parseApiEnv } from "@cinebridge/config";
import { verifyDeveloperOutboundWebhook } from "@cinebridge/domain";
import {
  GroundedLocalAIProvider,
  InMemoryVectorStoreProvider,
  TMDB_FIXTURES,
  TmdbMovieMetadataProvider,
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
  InMemoryDeveloperWebhookDispatcher,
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

async function createDeveloperHarness(opts?: { monthlyQuota?: number }) {
  const env = parseApiEnv({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    DATABASE_URL: "postgresql://unused:unused@localhost:5433/unused",
    REDIS_URL: "redis://localhost:6380",
    CORS_ORIGINS: "http://localhost:3000",
    SESSION_TOKEN_PEPPER: "phase9-dev-test-pepper-at-least-16-chars",
    ADMIN_REQUIRE_MFA: "false",
    COMMERCIAL_MODE: "false",
  });

  const tmdbFetch: FetchLike = async (url) => {
    if (String(url).includes("/trending/movie/week")) {
      return jsonRes({
        results: [TMDB_FIXTURES.interstellarDetail],
      });
    }
    return jsonRes({}, 404);
  };

  const clock = new FakeClock(new Date("2026-11-25T14:00:00.000Z"));
  const outboxRepo = new InMemoryOutboxEventRepository();
  const userRepo = new InMemoryUserRepository(outboxRepo);
  const sessionRepo = new InMemorySessionRepository();
  const auditRepo = new InMemoryAuditEventRepository();
  const catalogRepo = new InMemoryCatalogRepository();
  const providerOpsRepo = new InMemoryProviderOpsRepository();
  const personalLibraryRepo = new InMemoryPersonalLibraryRepository(catalogRepo);
  const collectionRepo = new InMemoryCollectionRepository(catalogRepo, userRepo);
  const diaryRepo = new InMemoryDiaryRepository(catalogRepo, userRepo);
  const discoveryRepo = new InMemoryDiscoveryRepository();
  const socialRepo = new InMemorySocialRepository(
    userRepo,
    catalogRepo,
    personalLibraryRepo,
    collectionRepo,
  );
  const devRepo = new InMemoryDeveloperRepository(catalogRepo);
  const webhookDispatcher = new InMemoryDeveloperWebhookDispatcher();

  const { container, pino } = createApiContainer(env, {
    userRepository: userRepo,
    sessionRepository: sessionRepo,
    auditEventRepository: auditRepo,
    catalogRepository: catalogRepo,
    providerOpsRepository: providerOpsRepo,
    personalLibraryRepository: personalLibraryRepo,
    collectionRepository: collectionRepo,
    diaryRepository: diaryRepo,
    discoveryRepository: discoveryRepo,
    socialRepository: socialRepo,
    aiRepository: new InMemoryAIRepository(),
    aiProvider: new GroundedLocalAIProvider(),
    vectorStoreProvider: new InMemoryVectorStoreProvider(),
    billingRepository: new InMemoryBillingRepository(),
    partnerBookingRepository: new InMemoryPartnerBookingRepository(),
    developerRepository: devRepo,
    communityRepository: new InMemoryCommunityRepository(userRepo),
    developerWebhookDispatcher: webhookDispatcher,
    developerConfig: {
      apiKeyPepper: env.SESSION_TOKEN_PEPPER,
      defaultMonthlyQuota: opts?.monthlyQuota ?? 100,
      defaultRateLimitPerMinute: 60,
      webhookMaxRetries: 2,
    },
    storageProvider: new InMemoryStorageProvider(clock),
    cacheService: new InMemoryCacheService(),
    movieProviders: [new TmdbMovieMetadataProvider({ apiKey: "p9-key", fetchFn: tmdbFetch })],
    tvProviders: [],
    passwordHasher: new FastPasswordHasher(),
    tokenService: new InMemoryTokenService(env.SESSION_TOKEN_PEPPER),
    clock,
    logger: new SilentLogger(),
    healthChecker: new InMemoryHealthChecker(),
  });

  const app = createExpressApp(container, env, pino);

  const adminRes = await request(app).post("/v1/auth/signup").send({
    email: "dev-admin@cinebridge.test",
    password: "DevAdminPassword2026!",
    username: "dev_admin",
    displayName: "Dev Admin",
  });
  userRepo.setRole(adminRes.body.user.id as string, "ADMIN", true);
  await request(app)
    .post("/v1/admin/sync")
    .set("Authorization", `Bearer ${adminRes.body.session.accessToken}`)
    .send({ providerId: "tmdb", mode: "trending", limit: 5 });

  const titleId = (await request(app).get("/v1/catalog/titles")).body.items[0].id as string;

  const devUser = await request(app).post("/v1/auth/signup").send({
    email: "partner-dev@cinebridge.test",
    password: "DevPartnerPassword2026!",
    username: "partner_dev",
    displayName: "Partner Dev",
  });

  return {
    app,
    titleId,
    devToken: devUser.body.session.accessToken as string,
    devRepo,
    webhookDispatcher,
    clock,
  };
}

describe("Phase 9: Licensed Developer Platform, Rights-Leakage Audit, Keys, Quotas & Webhooks", () => {
  it("Rights-Leakage Audit: emits ZERO restricted third-party fields on /v1/developer/* and only emits redistributable=true fields", async () => {
    const { app, titleId, devToken, devRepo, clock } = await createDeveloperHarness();

    await request(app)
      .post("/v1/developer/account")
      .set("Authorization", `Bearer ${devToken}`)
      .send({ organizationName: "Cinema Analytics Studio", websiteUrl: "https://analytics.example" })
      .expect(201);

    const keyRes = await request(app)
      .post("/v1/developer/keys")
      .set("Authorization", `Bearer ${devToken}`)
      .send({ name: "Production Read Key", scopes: ["catalog:read", "releases:read"] })
      .expect(201);

    const plaintextKey = keyRes.body.plaintextKey as string;
    expect(plaintextKey.startsWith("cb_live_")).toBe(true);

    // Verify plaintext key is NEVER stored in repository (hash only!)
    const storedKey = devRepo.apiKeys.get(keyRes.body.apiKey.id as string)!;
    expect(storedKey.keyHash).not.toContain(plaintextKey);
    expect(storedKey.keyHash).toHaveLength(64);

    // 1. All TMDB fields have redistributable=false -> ZERO restricted fields may appear in Developer API!
    const listRes = await request(app)
      .get("/v1/developer/catalog/titles")
      .set("X-API-Key", plaintextKey)
      .expect(200);

    const rawListJson = JSON.stringify(listRes.body);
    expect(rawListJson).not.toContain(TMDB_FIXTURES.interstellarDetail.overview);
    expect(rawListJson).not.toContain("image.tmdb.org");
    expect(listRes.body.items[0].overview).toBeNull();
    expect(listRes.body.items[0].posterUrl).toBeNull();
    expect(listRes.body.items[0].backdropUrl).toBeNull();
    expect(listRes.body.items[0].canonicalTitle).toBeNull();
    expect(listRes.body.items[0].rights.redistributableOnly).toBe(true);
    expect(listRes.body.items[0].rights.omittedRestrictedFields).toContain("overview");

    // 2. Mark ONLY canonicalTitle as explicitly redistributable=true -> emitted cleanly while overview/posterUrl remain null
    devRepo.extraProvenances.set(titleId, [
      {
        id: "prov-cleared-1",
        entityType: "TITLE",
        entityId: titleId,
        fieldName: "canonicalTitle",
        provider: "cinebridge-editorial",
        licensePolicy: "COMMERCIAL_LICENSED",
        attributionText: "CineBridge Licensed Editorial",
        redistributable: true,
        sourceUpdatedAt: clock.now(),
        fetchedAt: clock.now(),
      },
    ]);

    const detailRes = await request(app)
      .get(`/v1/developer/catalog/titles/${titleId}`)
      .set("X-API-Key", plaintextKey)
      .expect(200);

    expect(detailRes.body.canonicalTitle).toBe("Interstellar");
    expect(detailRes.body.overview).toBeNull();
    expect(detailRes.body.posterUrl).toBeNull();
    expect(detailRes.body.rights.includedRedistributableFields).toEqual(["canonicalTitle"]);
    expect(detailRes.body.rights.attributions).toContain("CineBridge Licensed Editorial");
  });

  it("enforces scope isolation, instant key revocation, monthly quota throttling, and Developer OpenAPI spec", async () => {
    const { app, devToken } = await createDeveloperHarness({ monthlyQuota: 2 });

    const spec = await request(app).get("/v1/developer/openapi.json").expect(200);
    expect(spec.body.openapi).toBe("3.1.0");
    expect(spec.body.paths["/catalog/titles"]).toBeDefined();

    await request(app)
      .post("/v1/developer/account")
      .set("Authorization", `Bearer ${devToken}`)
      .send({ organizationName: "Quota Lab" })
      .expect(201);

    // Key with ONLY releases:read cannot call catalog:read endpoint
    const releasesOnlyKey = await request(app)
      .post("/v1/developer/keys")
      .set("Authorization", `Bearer ${devToken}`)
      .send({ name: "Releases Key", scopes: ["releases:read"] })
      .expect(201);

    const deniedScope = await request(app)
      .get("/v1/developer/catalog/titles")
      .set("X-API-Key", releasesOnlyKey.body.plaintextKey);
    expect(deniedScope.status).toBe(403);
    expect(deniedScope.body.code).toBe("INSUFFICIENT_API_SCOPE");

    // Catalog key hits monthly quota=2 -> 3rd request throttled with 429
    const catalogKey = await request(app)
      .post("/v1/developer/keys")
      .set("Authorization", `Bearer ${devToken}`)
      .send({ name: "Catalog Key", scopes: ["catalog:read"] })
      .expect(201);

    await request(app)
      .get("/v1/developer/catalog/titles")
      .set("X-API-Key", catalogKey.body.plaintextKey)
      .expect(200);
    await request(app)
      .get("/v1/developer/catalog/titles")
      .set("X-API-Key", catalogKey.body.plaintextKey)
      .expect(200);
    await request(app)
      .get("/v1/developer/catalog/titles")
      .set("X-API-Key", catalogKey.body.plaintextKey)
      .expect(429);

    const usage = await request(app)
      .get("/v1/developer/usage")
      .set("Authorization", `Bearer ${devToken}`)
      .expect(200);
    expect(usage.body.totalRequests).toBe(2);
    expect(usage.body.remainingQuota).toBe(0);

    // Revoking key immediately blocks access with 401
    await request(app)
      .delete(`/v1/developer/keys/${catalogKey.body.apiKey.id}`)
      .set("Authorization", `Bearer ${devToken}`)
      .expect(204);

    await request(app)
      .get("/v1/developer/catalog/titles")
      .set("X-API-Key", catalogKey.body.plaintextKey)
      .expect(401);
  });

  it("signs outbound developer webhooks with verifiable HMAC-SHA256 and routes persistent failures to DLQ", async () => {
    const { app, devToken, webhookDispatcher, clock } = await createDeveloperHarness();

    await request(app)
      .post("/v1/developer/account")
      .set("Authorization", `Bearer ${devToken}`)
      .send({ organizationName: "Webhook Consumer" })
      .expect(201);

    const epRes = await request(app)
      .post("/v1/developer/webhooks")
      .set("Authorization", `Bearer ${devToken}`)
      .send({
        url: "https://consumer.example/webhooks/cinebridge",
        events: ["catalog.title.updated", "developer.webhook.test"],
      })
      .expect(201);

    const signingSecret = epRes.body.signingSecret as string;
    const endpointId = epRes.body.endpoint.id as string;

    // Successful signed delivery
    const okDelivery = await request(app)
      .post(`/v1/developer/webhooks/${endpointId}/test`)
      .set("Authorization", `Bearer ${devToken}`)
      .expect(200);

    expect(okDelivery.body.status).toBe("DELIVERED");
    expect(okDelivery.body.attempts).toBe(1);

    const sent = webhookDispatcher.deliveries[0]!;
    expect(
      verifyDeveloperOutboundWebhook({
        rawBody: sent.body,
        secret: signingSecret,
        signatureHeader: sent.signatureHeader,
        now: clock.now(),
      }),
    ).toBe(true);

    // Simulate persistent downstream 502 failures -> retries (1 + 2 = 3 attempts) -> DLQ
    webhookDispatcher.failNextCount = 10;
    const dlqDelivery = await request(app)
      .post(`/v1/developer/webhooks/${endpointId}/test`)
      .set("Authorization", `Bearer ${devToken}`)
      .expect(200);

    expect(dlqDelivery.body.status).toBe("DLQ");
    expect(dlqDelivery.body.attempts).toBe(3);
    expect(dlqDelivery.body.httpStatus).toBe(502);
  });
});
