import "reflect-metadata";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { parseApiEnv } from "@cinebridge/config";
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

function createTestHarness(extraEnv: Record<string, string> = {}) {
  const env = parseApiEnv({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    DATABASE_URL: "postgresql://unused:unused@localhost:5433/unused",
    REDIS_URL: "redis://localhost:6380",
    CORS_ORIGINS: "http://localhost:3000",
    SESSION_TOKEN_PEPPER: "test-pepper-at-least-16-chars-long",
    SESSION_TTL_SECONDS: "3600",
    ADMIN_REQUIRE_MFA: "true",
    ...extraEnv,
  });

  const clock = new FakeClock(new Date("2026-11-24T12:00:00.000Z"));
  const outboxRepo = new InMemoryOutboxEventRepository();
  const userRepo = new InMemoryUserRepository(outboxRepo);
  const sessionRepo = new InMemorySessionRepository();
  const auditRepo = new InMemoryAuditEventRepository();
  const logger = new SilentLogger();

  const catalogRepo = new InMemoryCatalogRepository();
  const personalLibraryRepo = new InMemoryPersonalLibraryRepository(catalogRepo);
  const collectionRepo = new InMemoryCollectionRepository(catalogRepo, userRepo);
  const { container, pino } = createApiContainer(env, {
    userRepository: userRepo,
    sessionRepository: sessionRepo,
    auditEventRepository: auditRepo,
    catalogRepository: catalogRepo,
    providerOpsRepository: new InMemoryProviderOpsRepository(),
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
    cacheService: new InMemoryCacheService(),
    passwordHasher: new FastPasswordHasher(),
    tokenService: new InMemoryTokenService(env.SESSION_TOKEN_PEPPER),
    clock,
    logger,
    healthChecker: new InMemoryHealthChecker(),
  });

  const app = createExpressApp(container, env, pino);
  return { app, clock, userRepo, sessionRepo, auditRepo, outboxRepo };
}

describe("CineBridge API (InversifyJS + in-memory adapters)", () => {
  it("exposes /health, /v1/openapi.json, and X-Request-Id header", async () => {
    const { app } = createTestHarness();

    const healthRes = await request(app).get("/health").set("X-Request-Id", "req-test-123");
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers["x-request-id"]).toBe("req-test-123");
    expect(healthRes.body.status).toBe("ok");
    expect(healthRes.body.checks.database).toBe("in-memory");

    const specRes = await request(app).get("/v1/openapi.json");
    expect(specRes.status).toBe(200);
    expect(specRes.body.openapi).toBe("3.1.0");
    expect(specRes.body.paths["/me"]).toBeDefined();
  });

  it("rejects unauthenticated requests to protected GET /v1/me", async () => {
    const { app } = createTestHarness();

    const res = await request(app).get("/v1/me");
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("UNAUTHORIZED");
    expect(res.body.requestId).toBeTruthy();
  });

  it("supports signup, cookie & bearer auth, outbox emission, duplicate checks, rotation, expiration, and logout", async () => {
    const { app, clock, outboxRepo, auditRepo } = createTestHarness();

    // 1. Sign up
    const signupRes = await request(app).post("/v1/auth/signup").send({
      email: "Nino@CineBridge.ge",
      password: "CinemaPassword2026!",
      username: "nino_film",
      displayName: "Nino K.",
      countryCode: "GE",
      timezone: "Asia/Tbilisi",
    });

    expect(signupRes.status).toBe(201);
    expect(signupRes.body.user.email).toBe("nino@cinebridge.ge");
    expect(signupRes.body.user.passwordHash).toBeUndefined();
    expect(signupRes.body.profile.username).toBe("nino_film");
    expect(signupRes.body.preference.currencyCode).toBe("GEL");
    expect(signupRes.body.preference.defaultDiaryVisibility).toBe("PRIVATE");
    expect(signupRes.body.session.accessToken).toBeTruthy();
    expect(signupRes.headers["set-cookie"]).toBeDefined();
    expect(outboxRepo.events).toHaveLength(1);
    expect(outboxRepo.events[0]?.eventType).toBe("iam.user.registered");

    const token1 = signupRes.body.session.accessToken as string;
    const cookieHeader = (signupRes.headers["set-cookie"] as unknown as string[])[0]!;

    // 2. Duplicate email & duplicate username rejected
    const dupEmail = await request(app).post("/v1/auth/signup").send({
      email: "nino@cinebridge.ge",
      password: "CinemaPassword2026!",
      username: "other_user",
      displayName: "Other",
    });
    expect(dupEmail.status).toBe(409);
    expect(dupEmail.body.code).toBe("EMAIL_TAKEN");

    const dupUser = await request(app).post("/v1/auth/signup").send({
      email: "other@cinebridge.ge",
      password: "CinemaPassword2026!",
      username: "nino_film",
      displayName: "Other",
    });
    expect(dupUser.status).toBe(409);
    expect(dupUser.body.code).toBe("USERNAME_TAKEN");

    // 3. Protected /v1/me via Bearer token AND via Cookie
    const meBearer = await request(app).get("/v1/me").set("Authorization", `Bearer ${token1}`);
    expect(meBearer.status).toBe(200);
    expect(meBearer.body.profile.username).toBe("nino_film");

    const meCookie = await request(app).get("/v1/me").set("Cookie", cookieHeader);
    expect(meCookie.status).toBe(200);
    expect(meCookie.body.user.email).toBe("nino@cinebridge.ge");

    // 4. CSRF check blocks disallowed Origin for cookie-authenticated POST
    const csrfBlocked = await request(app)
      .post("/v1/auth/logout")
      .set("Cookie", cookieHeader)
      .set("Origin", "https://evil.example");
    expect(csrfBlocked.status).toBe(403);
    expect(csrfBlocked.body.code).toBe("CSRF_ORIGIN_MISMATCH");

    // 5. Session rotation invalidates old token
    const refreshRes = await request(app)
      .post("/v1/auth/refresh")
      .set("Authorization", `Bearer ${token1}`);
    expect(refreshRes.status).toBe(200);
    const token2 = refreshRes.body.session.accessToken as string;
    expect(token2).not.toBe(token1);

    const oldTokenMe = await request(app).get("/v1/me").set("Authorization", `Bearer ${token1}`);
    expect(oldTokenMe.status).toBe(401);

    const newTokenMe = await request(app).get("/v1/me").set("Authorization", `Bearer ${token2}`);
    expect(newTokenMe.status).toBe(200);

    // 6. Logout revokes session
    const logoutRes = await request(app)
      .post("/v1/auth/logout")
      .set("Authorization", `Bearer ${token2}`);
    expect(logoutRes.status).toBe(204);

    const afterLogoutMe = await request(app).get("/v1/me").set("Authorization", `Bearer ${token2}`);
    expect(afterLogoutMe.status).toBe(401);

    // 7. Login & session expiry check
    const badLogin = await request(app).post("/v1/auth/login").send({
      email: "nino@cinebridge.ge",
      password: "WrongPassword999!",
    });
    expect(badLogin.status).toBe(401);
    expect(auditRepo.events.some((e) => e.action === "auth.login_failed")).toBe(true);

    const goodLogin = await request(app).post("/v1/auth/login").send({
      email: "nino@cinebridge.ge",
      password: "CinemaPassword2026!",
    });
    expect(goodLogin.status).toBe(200);
    const token3 = goodLogin.body.session.accessToken as string;

    // Advance clock past TTL (3600s)
    clock.advanceSeconds(3601);
    const expiredMe = await request(app).get("/v1/me").set("Authorization", `Bearer ${token3}`);
    expect(expiredMe.status).toBe(401);
    expect(expiredMe.body.code).toBe("SESSION_INVALID");
  });

  it("enforces RBAC and Admin MFA policy on /v1/admin/status", async () => {
    const { app, userRepo } = createTestHarness({ ADMIN_REQUIRE_MFA: "true" });

    const signup = await request(app).post("/v1/auth/signup").send({
      email: "admin@cinebridge.io",
      password: "AdminPassword2026!",
      username: "cb_admin",
      displayName: "Admin",
    });
    const userId = signup.body.user.id as string;
    const token = signup.body.session.accessToken as string;

    // Regular user -> 403
    const asUser = await request(app)
      .get("/v1/admin/status")
      .set("Authorization", `Bearer ${token}`);
    expect(asUser.status).toBe(403);

    // Admin without MFA -> 403 ADMIN_MFA_REQUIRED
    userRepo.setRole(userId, "ADMIN", false);
    const asAdminNoMfa = await request(app)
      .get("/v1/admin/status")
      .set("Authorization", `Bearer ${token}`);
    expect(asAdminNoMfa.status).toBe(403);
    expect(asAdminNoMfa.body.code).toBe("ADMIN_MFA_REQUIRED");

    // Admin with MFA -> 200
    userRepo.setRole(userId, "ADMIN", true);
    const asAdminMfa = await request(app)
      .get("/v1/admin/status")
      .set("Authorization", `Bearer ${token}`);
    expect(asAdminMfa.status).toBe(200);
    expect(asAdminMfa.body.role).toBe("ADMIN");
  });
});
