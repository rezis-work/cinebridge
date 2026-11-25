import "reflect-metadata";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { parseApiEnv } from "@cinebridge/config";
import {
  AuthorizedCinemaPartnerProvider,
  GroundedLocalAIProvider,
  InMemoryVectorStoreProvider,
  signPartnerWebhookPayload,
  signStripeWebhookPayload,
  StripePaymentProvider,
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

const STRIPE_SECRET = "whsec_test_billing_secret_32chars_ok";
const PARTNER_SECRET = "whsec_test_partner_secret_32chars_ok";

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function createPhase8Harness(opts?: { commercialLicensed?: boolean }) {
  const env = parseApiEnv({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    DATABASE_URL: "postgresql://unused:unused@localhost:5433/unused",
    REDIS_URL: "redis://localhost:6380",
    CORS_ORIGINS: "http://localhost:3000",
    SESSION_TOKEN_PEPPER: "phase8-test-pepper-at-least-16-chars",
    ADMIN_REQUIRE_MFA: "false",
    COMMERCIAL_MODE: opts?.commercialLicensed ? "true" : "false",
    STRIPE_WEBHOOK_SECRET: STRIPE_SECRET,
    PARTNER_WEBHOOK_SECRET: PARTNER_SECRET,
    TMDB_COMMERCIAL_LICENSED: opts?.commercialLicensed ? "true" : "false",
    TVMAZE_COMMERCIAL_LICENSED: opts?.commercialLicensed ? "true" : "false",
    WATCHMODE_COMMERCIAL_LICENSED: opts?.commercialLicensed ? "true" : "false",
  });

  const tmdbFetch: FetchLike = async (url) => {
    if (String(url).includes("/trending/movie/week")) {
      return jsonRes({
        results: [TMDB_FIXTURES.interstellarDetail],
      });
    }
    return jsonRes({}, 404);
  };

  const clock = new FakeClock(new Date("2026-11-25T12:00:00.000Z"));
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
  const aiRepo = new InMemoryAIRepository();
  const billingRepo = new InMemoryBillingRepository();
  const partnerBookingRepo = new InMemoryPartnerBookingRepository();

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
    aiRepository: aiRepo,
    billingRepository: billingRepo,
    partnerBookingRepository: partnerBookingRepo,
    developerRepository: new InMemoryDeveloperRepository(catalogRepo),
    communityRepository: new InMemoryCommunityRepository(userRepo),
    aiProvider: new GroundedLocalAIProvider(),
    vectorStoreProvider: new InMemoryVectorStoreProvider(),
    paymentProvider: new StripePaymentProvider({ webhookSecret: STRIPE_SECRET }),
    cinemaProvider: new AuthorizedCinemaPartnerProvider({ webhookSecret: PARTNER_SECRET }),
    storageProvider: new InMemoryStorageProvider(clock),
    cacheService: new InMemoryCacheService(),
    movieProviders: [
      new TmdbMovieMetadataProvider({
        apiKey: "p8-key",
        fetchFn: tmdbFetch,
        commercialAllowed: Boolean(opts?.commercialLicensed),
      }),
    ],
    tvProviders: [],
    passwordHasher: new FastPasswordHasher(),
    tokenService: new InMemoryTokenService(env.SESSION_TOKEN_PEPPER),
    clock,
    logger: new SilentLogger(),
    healthChecker: new InMemoryHealthChecker(),
  });

  const app = createExpressApp(container, env, pino);

  async function signup(username: string, role?: "ADMIN") {
    const res = await request(app).post("/v1/auth/signup").send({
      email: `${username}@cinebridge.test`,
      password: "Phase8Password2026!",
      username,
      displayName: username.toUpperCase(),
    });
    const userId = res.body.user.id as string;
    if (role) userRepo.setRole(userId, role, true);
    return { userId, token: res.body.session.accessToken as string };
  }

  return { app, signup, clock, auditRepo };
}

describe("Phase 8: Billing Webhooks, Entitlements, Partner Bookings & Commercial Rights Gate", () => {
  it("verifies signed Stripe webhooks, handles idempotent replays, and materializes/downgrades entitlements", async () => {
    const { app, signup, clock } = await createPhase8Harness();
    const user = await signup("billing_member");
    const nowSec = Math.floor(clock.now().getTime() / 1000);

    // Public plan catalog
    const plansRes = await request(app).get("/v1/billing/plans").expect(200);
    expect(plansRes.body.plans.map((p: { tier: string }) => p.tier)).toEqual([
      "FREE",
      "PREMIUM",
      "DEVELOPER",
      "BUSINESS",
    ]);

    // Default user starts on FREE tier
    const initial = await request(app)
      .get("/v1/billing/me")
      .set("Authorization", `Bearer ${user.token}`)
      .expect(200);
    expect(initial.body.subscription.tier).toBe("FREE");

    // Initiate checkout
    const checkout = await request(app)
      .post("/v1/billing/checkout")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ tier: "PREMIUM" })
      .expect(200);
    expect(checkout.body.checkoutUrl).toContain("session_id=cs_test_");

    // Unsigned / tampered Stripe webhook rejected with 401
    const upgradePayload = JSON.stringify({
      id: "evt_upgrade_001",
      type: "checkout.session.completed",
      data: {
        object: {
          customer: "cus_test_1",
          subscription: "sub_test_1",
          status: "active",
          metadata: { userId: user.userId, tier: "PREMIUM" },
        },
      },
    });
    await request(app)
      .post("/v1/billing/webhooks/stripe")
      .set("Content-Type", "application/json")
      .set("stripe-signature", "t=123,v1=deadbeef")
      .send(upgradePayload)
      .expect(401);

    // Valid signed Stripe webhook upgrades to PREMIUM
    const validSig = signStripeWebhookPayload(upgradePayload, STRIPE_SECRET, nowSec);
    const wh1 = await request(app)
      .post("/v1/billing/webhooks/stripe")
      .set("Content-Type", "application/json")
      .set("stripe-signature", validSig)
      .send(upgradePayload)
      .expect(200);
    expect(wh1.body.duplicate).toBe(false);

    // Replay of exact same webhook is idempotently deduplicated
    const whReplay = await request(app)
      .post("/v1/billing/webhooks/stripe")
      .set("Content-Type", "application/json")
      .set("stripe-signature", validSig)
      .send(upgradePayload)
      .expect(200);
    expect(whReplay.body.duplicate).toBe(true);

    // Verify materialized PREMIUM entitlements
    const afterUpgrade = await request(app)
      .get("/v1/billing/me")
      .set("Authorization", `Bearer ${user.token}`)
      .expect(200);
    expect(afterUpgrade.body.subscription.tier).toBe("PREMIUM");
    const aiQuotaEnt = (
      afterUpgrade.body.entitlements as Array<{ key: string; limitValue: number | null }>
    ).find((e) => e.key === "ai.daily_requests");
    expect(aiQuotaEnt?.limitValue).toBe(150);

    // Billing portal link works once customer exists
    const portal = await request(app)
      .post("/v1/billing/portal")
      .set("Authorization", `Bearer ${user.token}`)
      .expect(200);
    expect(portal.body.portalUrl).toContain("cus_test_1");

    // Subscription deletion webhook downgrades cleanly back to FREE
    const cancelPayload = JSON.stringify({
      id: "evt_cancel_002",
      type: "customer.subscription.deleted",
      data: {
        object: {
          id: "sub_test_1",
          customer: "cus_test_1",
          metadata: { userId: user.userId },
        },
      },
    });
    const cancelSig = signStripeWebhookPayload(cancelPayload, STRIPE_SECRET, nowSec);
    await request(app)
      .post("/v1/billing/webhooks/stripe")
      .set("Content-Type", "application/json")
      .set("stripe-signature", cancelSig)
      .send(cancelPayload)
      .expect(200);

    const afterCancel = await request(app)
      .get("/v1/billing/me")
      .set("Authorization", `Bearer ${user.token}`)
      .expect(200);
    expect(afterCancel.body.subscription.tier).toBe("FREE");
    expect(afterCancel.body.subscription.status).toBe("CANCELED");
  });

  it("enforces strict Cinema Partner booking state machine (never confirmed without signed partner webhook)", async () => {
    const { app, signup, clock } = await createPhase8Harness();
    const alice = await signup("partner_alice");
    const bob = await signup("partner_bob");
    const nowSec = Math.floor(clock.now().getTime() / 1000);

    // Create cinema venue
    const cinema = await request(app)
      .post("/v1/cinemas")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ name: "Cavea Galleria", city: "Tbilisi", countryCode: "GE" })
      .expect(201);

    // Fetch authorized showtimes
    const showtimesRes = await request(app)
      .get(`/v1/partners/cinemas/${cinema.body.id}/showtimes?date=2026-11-25`)
      .expect(200);
    expect(showtimesRes.body.showtimes.length).toBeGreaterThan(0);
    const showtimeId = showtimesRes.body.showtimes[0].showtimeId as string;

    // Alice initiates partner booking -> status MUST be REDIRECTED (never CONFIRMED)
    const booking = await request(app)
      .post("/v1/partners/bookings")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({
        cinemaId: cinema.body.id,
        partnerShowtimeId: showtimeId,
        ticketCount: 2,
        totalPriceMinor: 4800,
        currencyCode: "GEL",
      })
      .expect(201);
    expect(booking.body.status).toBe("REDIRECTED");
    expect(booking.body.partnerConfirmedAt).toBeNull();
    expect(booking.body.referralUrl).toContain(booking.body.id);

    // Bob cannot cancel Alice's booking (anti-IDOR)
    await request(app)
      .post(`/v1/partners/bookings/${booking.body.id}/cancel`)
      .set("Authorization", `Bearer ${bob.token}`)
      .expect(404);

    // Unsigned partner webhook rejected 401
    const confirmBody = JSON.stringify({
      eventId: "pevt_confirm_001",
      bookingId: booking.body.id,
      status: "CONFIRMED",
      partnerReference: "CAVEA-2026-8841",
      seatSummary: "Row F Seats 11-12",
    });
    await request(app)
      .post("/v1/partners/webhooks/cinebridge-partner-pilot")
      .set("Content-Type", "application/json")
      .set("x-partner-signature", "t=1,v1=bad")
      .send(confirmBody)
      .expect(401);

    // Valid signed partner webhook transitions booking to CONFIRMED
    const sig = signPartnerWebhookPayload(confirmBody, PARTNER_SECRET, nowSec);
    const confirmed = await request(app)
      .post("/v1/partners/webhooks/cinebridge-partner-pilot")
      .set("Content-Type", "application/json")
      .set("x-partner-signature", sig)
      .send(confirmBody)
      .expect(200);
    expect(confirmed.body.duplicate).toBe(false);
    expect(confirmed.body.booking.status).toBe("CONFIRMED");
    expect(confirmed.body.booking.partnerReference).toBe("CAVEA-2026-8841");
    expect(confirmed.body.booking.partnerConfirmedAt).toBeTruthy();

    // Duplicate partner webhook is idempotent
    const dup = await request(app)
      .post("/v1/partners/webhooks/cinebridge-partner-pilot")
      .set("Content-Type", "application/json")
      .set("x-partner-signature", sig)
      .send(confirmBody)
      .expect(200);
    expect(dup.body.duplicate).toBe(true);

    // User cannot cancel an already confirmed booking
    await request(app)
      .post(`/v1/partners/bookings/${booking.body.id}/cancel`)
      .set("Authorization", `Bearer ${alice.token}`)
      .expect(409);
  });

  it("evaluates Commercial Rights Gate readiness for admins and denies regular users", async () => {
    const blockedHarness = await createPhase8Harness({ commercialLicensed: false });
    const regular = await blockedHarness.signup("reg_user");
    const admin = await blockedHarness.signup("rights_admin", "ADMIN");

    await request(blockedHarness.app)
      .get("/v1/admin/commercial-readiness")
      .set("Authorization", `Bearer ${regular.token}`)
      .expect(403);

    const reportBlocked = await request(blockedHarness.app)
      .get("/v1/admin/commercial-readiness")
      .set("Authorization", `Bearer ${admin.token}`)
      .expect(200);
    expect(reportBlocked.body.readyForCommercialLaunch).toBe(false);
    expect(reportBlocked.body.blockedProviderIds).toContain("tmdb");

    const clearedHarness = await createPhase8Harness({ commercialLicensed: true });
    const clearedAdmin = await clearedHarness.signup("cleared_admin", "ADMIN");
    const reportCleared = await request(clearedHarness.app)
      .get("/v1/admin/commercial-readiness")
      .set("Authorization", `Bearer ${clearedAdmin.token}`)
      .expect(200);
    expect(reportCleared.body.readyForCommercialLaunch).toBe(true);
    expect(reportCleared.body.blockedProviderIds).toEqual([]);
  });
});
