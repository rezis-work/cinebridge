import "reflect-metadata";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { parseApiEnv } from "@cinebridge/config";
import {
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

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function createSocialHarness() {
  const env = parseApiEnv({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    DATABASE_URL: "postgresql://unused:unused@localhost:5433/unused",
    REDIS_URL: "redis://localhost:6380",
    CORS_ORIGINS: "http://localhost:3000",
    SESSION_TOKEN_PEPPER: "social-test-pepper-at-least-16-chars",
    ADMIN_REQUIRE_MFA: "false",
    COMMERCIAL_MODE: "false",
  });

  const tmdbFetch: FetchLike = async (url) => {
    if (String(url).includes("/trending/movie/week")) {
      return jsonRes({
        results: [TMDB_FIXTURES.interstellarDetail, ...TMDB_FIXTURES.trendingMovies.results.slice(1)],
      });
    }
    return jsonRes({}, 404);
  };

  const clock = new FakeClock(new Date("2026-11-25T10:00:00.000Z"));
  const outboxRepo = new InMemoryOutboxEventRepository();
  const userRepo = new InMemoryUserRepository(outboxRepo);
  const sessionRepo = new InMemorySessionRepository();
  const auditRepo = new InMemoryAuditEventRepository();
  const catalogRepo = new InMemoryCatalogRepository();
  const providerOpsRepo = new InMemoryProviderOpsRepository();
  const personalLibraryRepo = new InMemoryPersonalLibraryRepository(catalogRepo);
  const collectionRepo = new InMemoryCollectionRepository(catalogRepo, userRepo);
  const diaryRepo = new InMemoryDiaryRepository(catalogRepo, userRepo);
  const socialRepo = new InMemorySocialRepository(
    userRepo,
    catalogRepo,
    personalLibraryRepo,
    collectionRepo,
  );

  const { container, pino } = createApiContainer(env, {
    userRepository: userRepo,
    sessionRepository: sessionRepo,
    auditEventRepository: auditRepo,
    catalogRepository: catalogRepo,
    providerOpsRepository: providerOpsRepo,
    personalLibraryRepository: personalLibraryRepo,
    collectionRepository: collectionRepo,
    diaryRepository: diaryRepo,
    discoveryRepository: new InMemoryDiscoveryRepository(),
    socialRepository: socialRepo,
    aiRepository: new InMemoryAIRepository(),
    billingRepository: new InMemoryBillingRepository(),
    partnerBookingRepository: new InMemoryPartnerBookingRepository(),
    developerRepository: new InMemoryDeveloperRepository(catalogRepo),
    communityRepository: new InMemoryCommunityRepository(userRepo),
    storageProvider: new InMemoryStorageProvider(clock),
    cacheService: new InMemoryCacheService(),
    movieProviders: [new TmdbMovieMetadataProvider({ apiKey: "social-key", fetchFn: tmdbFetch })],
    tvProviders: [],
    passwordHasher: new FastPasswordHasher(),
    tokenService: new InMemoryTokenService(env.SESSION_TOKEN_PEPPER),
    clock,
    logger: new SilentLogger(),
    healthChecker: new InMemoryHealthChecker(),
  });

  const app = createExpressApp(container, env, pino);

  async function signup(username: string, role?: "ADMIN" | "MODERATOR") {
    const res = await request(app).post("/v1/auth/signup").send({
      email: `${username}@cinebridge.test`,
      password: "SocialPassword2026!",
      username,
      displayName: username.toUpperCase(),
    });
    const userId = res.body.user.id as string;
    if (role) userRepo.setRole(userId, role, true);
    return {
      userId,
      username,
      token: res.body.session.accessToken as string,
    };
  }

  const admin = await signup("soc_admin", "ADMIN");
  await request(app)
    .post("/v1/admin/sync")
    .set("Authorization", `Bearer ${admin.token}`)
    .send({ providerId: "tmdb", mode: "trending", limit: 5 });

  const titleId = (await request(app).get("/v1/catalog/titles")).body.items[0].id as string;
  return { app, signup, titleId, auditRepo, socialRepo, clock };
}

describe("Phase 6: Social Network, Spoiler Reviews, Privacy Gates & Moderation", () => {
  it("supports follow/unfollow, notifications + SSE stream, mute silence, and block severing", async () => {
    const { app, signup, titleId } = await createSocialHarness();
    const alice = await signup("alice_cine");
    const bob = await signup("bob_cine");
    const charlie = await signup("charlie_cine");

    // Alice follows Bob -> Bob receives a notification
    const followRes = await request(app)
      .post(`/v1/social/follow/${bob.userId}`)
      .set("Authorization", `Bearer ${alice.token}`);
    expect(followRes.status).toBe(204);

    const profileRes = await request(app)
      .get(`/v1/social/profiles/${bob.username}`)
      .set("Authorization", `Bearer ${alice.token}`);
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.followersCount).toBe(1);
    expect(profileRes.body.viewerFollows).toBe(true);

    const notifRes = await request(app)
      .get("/v1/social/notifications")
      .set("Authorization", `Bearer ${bob.token}`);
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.unreadCount).toBe(1);
    expect(notifRes.body.items[0].kind).toBe("NEW_FOLLOWER");

    // SSE stream sends initial connected event with unreadCount
    const sseRes = await request(app)
      .get("/v1/social/notifications/stream?once=true")
      .set("Authorization", `Bearer ${bob.token}`);
    expect(sseRes.status).toBe(200);
    expect(sseRes.headers["content-type"]).toContain("text/event-stream");
    expect(sseRes.text).toContain("event: connected");
    expect(sseRes.text).toContain('"unreadCount":1');

    // Bob and Charlie publish posts
    const bobPost = await request(app)
      .post("/v1/social/posts")
      .set("Authorization", `Bearer ${bob.token}`)
      .send({
        kind: "RECOMMENDATION",
        titleId,
        body: "Watch this in IMAX if you ever get the chance!",
        containsSpoilers: false,
      });
    expect(bobPost.status).toBe(201);

    await request(app)
      .post("/v1/social/posts")
      .set("Authorization", `Bearer ${charlie.token}`)
      .send({
        kind: "QUESTION",
        body: "What is your favorite Hans Zimmer score?",
        containsSpoilers: false,
      });

    // Alice's following feed shows Bob's post, not Charlie's
    const followingFeed = await request(app)
      .get("/v1/social/feed?scope=following")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(followingFeed.status).toBe(200);
    expect(followingFeed.body.items).toHaveLength(1);
    expect(followingFeed.body.items[0].authorId).toBe(bob.userId);

    // Alice mutes Charlie -> Charlie silently disappears from Alice's discovery feed
    await request(app)
      .post(`/v1/social/mute/${charlie.userId}`)
      .set("Authorization", `Bearer ${alice.token}`);

    const discFeed = await request(app)
      .get("/v1/social/feed?scope=discovery")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(discFeed.status).toBe(200);
    expect(
      (discFeed.body.items as Array<{ authorId: string }>).some(
        (p) => p.authorId === charlie.userId,
      ),
    ).toBe(false);

    // Bob blocks Alice -> mutual follow is severed, Alice cannot view Bob's profile or comment on Bob's post
    await request(app)
      .post(`/v1/social/block/${alice.userId}`)
      .set("Authorization", `Bearer ${bob.token}`);

    const blockedProfile = await request(app)
      .get(`/v1/social/profiles/${bob.username}`)
      .set("Authorization", `Bearer ${alice.token}`);
    expect(blockedProfile.status).toBe(404);

    const blockedComment = await request(app)
      .post(`/v1/social/posts/${bobPost.body.id}/comments`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ body: "Attempting to comment while blocked" });
    expect(blockedComment.status).toBe(403);
    expect(blockedComment.body.code).toBe("USER_BLOCKED");

    // Following feed no longer contains Bob's post
    const feedAfterBlock = await request(app)
      .get("/v1/social/feed?scope=following")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(feedAfterBlock.body.items).toHaveLength(0);
  });

  it("enforces spoiler-marked reviews and minimum-count platform aggregate rating threshold", async () => {
    const { app, signup, titleId } = await createSocialHarness();

    const users = await Promise.all([
      signup("rev_u1"),
      signup("rev_u2"),
      signup("rev_u3"),
      signup("rev_u4"),
      signup("rev_u5"),
    ]);

    // First 4 users rate the title (below threshold 5 -> aggregate remains hidden)
    for (const u of users.slice(0, 4)) {
      const rateRes = await request(app)
        .put(`/v1/me/ratings/${titleId}`)
        .set("Authorization", `Bearer ${u.token}`)
        .send({ score: 4.5 });
      expect(rateRes.status).toBe(200);
    }

    const reviewRes = await request(app)
      .put(`/v1/social/titles/${titleId}/reviews`)
      .set("Authorization", `Bearer ${users[0]!.token}`)
      .send({
        body: "The bookshelf sequence in the tesseract broke me completely.",
        containsSpoilers: true,
        screeningContext: "IMAX 70mm",
      });
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.containsSpoilers).toBe(true);

    // Helpful reaction increments helpfulCount
    await request(app)
      .post("/v1/social/reactions")
      .set("Authorization", `Bearer ${users[1]!.token}`)
      .send({ targetType: "REVIEW", targetId: reviewRes.body.id, kind: "HELPFUL" });

    const beforeThreshold = await request(app).get(
      `/v1/social/titles/${titleId}/reviews?sort=helpful`,
    );
    expect(beforeThreshold.status).toBe(200);
    expect(beforeThreshold.body.items[0].helpfulCount).toBe(1);
    expect(beforeThreshold.body.platformAggregate.sourceLabel).toBe("CineBridge Community Rating");
    expect(beforeThreshold.body.platformAggregate.ratingCount).toBe(4);
    expect(beforeThreshold.body.platformAggregate.meetsMinimumThreshold).toBe(false);
    expect(beforeThreshold.body.platformAggregate.averageScore).toBeNull();

    // 5th user rates 5.0 -> meets threshold (avg = (4*4.5 + 5)/5 = 4.6)
    const fifthRate = await request(app)
      .put(`/v1/me/ratings/${titleId}`)
      .set("Authorization", `Bearer ${users[4]!.token}`)
      .send({ score: 5.0 });
    expect(fifthRate.status).toBe(200);

    const afterThreshold = await request(app).get(`/v1/social/titles/${titleId}/reviews`);
    expect(afterThreshold.status).toBe(200);
    expect(afterThreshold.body.platformAggregate.meetsMinimumThreshold).toBe(true);
    expect(afterThreshold.body.platformAggregate.averageScore).toBe(4.6);
  });

  it("blocks sharing PRIVATE cinema visits and non-PUBLIC collections to the social feed", async () => {
    const { app, signup, titleId } = await createSocialHarness();
    const user = await signup("privacy_author");

    // Default cinema visit is PRIVATE
    const visit = await request(app)
      .post("/v1/cinema-visits")
      .set("Authorization", `Bearer ${user.token}`)
      .send({
        titleId,
        visitedAt: "2026-11-20T19:30:00.000Z",
        seat: "F12",
      });
    expect(visit.status).toBe(201);
    expect(visit.body.visibility).toBe("PRIVATE");

    const blockedVisitPost = await request(app)
      .post("/v1/social/posts")
      .set("Authorization", `Bearer ${user.token}`)
      .send({
        kind: "VISIT_CARD",
        visitId: visit.body.id,
        titleId,
        body: "Sharing my private visit!",
      });
    expect(blockedVisitPost.status).toBe(403);
    expect(blockedVisitPost.body.code).toBe("PRIVATE_VISIT_POST_BLOCKED");

    // Switching visit to PUBLIC allows VISIT_CARD post
    await request(app)
      .patch(`/v1/cinema-visits/${visit.body.id}`)
      .set("Authorization", `Bearer ${user.token}`)
      .send({ visibility: "PUBLIC" });

    const allowedVisitPost = await request(app)
      .post("/v1/social/posts")
      .set("Authorization", `Bearer ${user.token}`)
      .send({
        kind: "VISIT_CARD",
        visitId: visit.body.id,
        titleId,
        body: "Now public visit card!",
      });
    expect(allowedVisitPost.status).toBe(201);

    // Private collection cannot be posted as COLLECTION post
    const privateCol = await request(app)
      .post("/v1/collections")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ name: "Secret Vault", visibility: "PRIVATE" });
    expect(privateCol.status).toBe(201);

    const blockedColPost = await request(app)
      .post("/v1/social/posts")
      .set("Authorization", `Bearer ${user.token}`)
      .send({
        kind: "COLLECTION",
        collectionId: privateCol.body.id,
        body: "Check out my vault!",
      });
    expect(blockedColPost.status).toBe(403);
    expect(blockedColPost.body.code).toBe("PRIVATE_COLLECTION_POST_BLOCKED");
  });

  it("enforces moderation RBAC, content removal, audit trail, notifications, and appeals", async () => {
    const { app, signup, auditRepo } = await createSocialHarness();
    const author = await signup("post_author");
    const reporter = await signup("post_reporter");
    const moderator = await signup("trust_mod", "MODERATOR");

    const postRes = await request(app)
      .post("/v1/social/posts")
      .set("Authorization", `Bearer ${author.token}`)
      .send({
        kind: "REVIEW",
        body: "Unmarked major plot twist spoiler right here!",
        containsSpoilers: false,
      });
    const postId = postRes.body.id as string;

    // Regular user denied access to moderation queue
    const deniedQueue = await request(app)
      .get("/v1/admin/moderation/reports")
      .set("Authorization", `Bearer ${reporter.token}`);
    expect(deniedQueue.status).toBe(403);

    // Reporter files report
    const reportRes = await request(app)
      .post("/v1/social/reports")
      .set("Authorization", `Bearer ${reporter.token}`)
      .send({
        targetType: "POST",
        targetId: postId,
        reason: "UNMARKED_SPOILER",
        details: "Contains ending reveal without spoiler flag.",
      });
    expect(reportRes.status).toBe(201);
    const reportId = reportRes.body.id as string;

    // Moderator inspects queue and removes post
    const queue = await request(app)
      .get("/v1/admin/moderation/reports")
      .set("Authorization", `Bearer ${moderator.token}`);
    expect(queue.status).toBe(200);
    expect(queue.body.items.some((r: { id: string }) => r.id === reportId)).toBe(true);

    const resolve = await request(app)
      .post(`/v1/admin/moderation/reports/${reportId}/resolve`)
      .set("Authorization", `Bearer ${moderator.token}`)
      .send({
        action: "REMOVE_CONTENT",
        reason: "Confirmed unmarked spoiler.",
      });
    expect(resolve.status).toBe(200);
    expect(resolve.body.report.status).toBe("RESOLVED_REMOVED");

    // Removed post no longer appears in discovery feed
    const feedAfterRemove = await request(app).get("/v1/social/feed?scope=discovery");
    expect(
      (feedAfterRemove.body.items as Array<{ id: string }>).some((p) => p.id === postId),
    ).toBe(false);

    // Author received moderation notification
    const authorNotifs = await request(app)
      .get("/v1/social/notifications")
      .set("Authorization", `Bearer ${author.token}`);
    expect(authorNotifs.body.items[0].kind).toBe("MODERATION_UPDATE");

    // Author appeals removal
    const appeal = await request(app)
      .post(`/v1/social/reports/${reportId}/appeal`)
      .set("Authorization", `Bearer ${author.token}`)
      .send({ appealNote: "This was actually a fake rumor, not a real ending spoiler." });
    expect(appeal.status).toBe(200);
    expect(appeal.body.status).toBe("APPEALED");

    // Moderator restores content on appeal
    const restore = await request(app)
      .post(`/v1/admin/moderation/reports/${reportId}/resolve`)
      .set("Authorization", `Bearer ${moderator.token}`)
      .send({
        action: "RESTORE_CONTENT",
        reason: "Appeal accepted after review.",
      });
    expect(restore.status).toBe(200);

    const feedAfterRestore = await request(app).get("/v1/social/feed?scope=discovery");
    expect(
      (feedAfterRestore.body.items as Array<{ id: string }>).some((p) => p.id === postId),
    ).toBe(true);

    // Audit events recorded for report, resolve, appeal, and restore
    expect(auditRepo.events.filter((e) => e.action.startsWith("moderation.")).length).toBe(4);
  });

  it("powers public profile showcase: customization, All-Time 4, Taste Match %, Passport privacy, followers/following & private lock", async () => {
    const { app, signup, titleId } = await createSocialHarness();
    const rezi = await signup("rezi_cine");
    const nino = await signup("nino_cine");
    const giorgi = await signup("giorgi_cine");

    // Rezi customizes profile with preset avatar, rose accent, pinned favorite, and public passport
    const patchRes = await request(app)
      .patch("/v1/me/profile")
      .set("Authorization", `Bearer ${rezi.token}`)
      .send({
        displayName: "Rezi K.",
        bio: "Midnight Sci-Fi & IMAX purist.",
        avatarAssetKey: "preset:imax",
        bannerAssetKey: "auto",
        accentTheme: "rose",
        pinnedFavoriteTitleIds: [titleId],
        showPassportPublicly: true,
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.profile.accentTheme).toBe("rose");
    expect(patchRes.body.profile.avatarAssetKey).toBe("preset:imax");
    expect(patchRes.body.profile.pinnedFavoriteTitleIds).toEqual([titleId]);

    // Both Rezi and Nino log & rate the same film (high agreement -> Taste Match)
    await request(app)
      .put(`/v1/me/watch-history/${titleId}`)
      .set("Authorization", `Bearer ${rezi.token}`)
      .send({ status: "WATCHED", isFavorite: true })
      .expect(200);
    await request(app)
      .put(`/v1/me/ratings/${titleId}`)
      .set("Authorization", `Bearer ${rezi.token}`)
      .send({ score: 5 })
      .expect(200);
    await request(app)
      .put(`/v1/social/titles/${titleId}/reviews`)
      .set("Authorization", `Bearer ${rezi.token}`)
      .send({ body: "Absolute IMAX transcendence.", containsSpoilers: false })
      .expect(200);
    await request(app)
      .post("/v1/collections")
      .set("Authorization", `Bearer ${rezi.token}`)
      .send({ name: "All-Time Sci-Fi", visibility: "PUBLIC" })
      .expect(201);

    // Rezi logs one PUBLIC cinema visit with seat/price (must NEVER leak seat/price on public passport!)
    await request(app)
      .post("/v1/cinema-visits")
      .set("Authorization", `Bearer ${rezi.token}`)
      .send({
        titleId,
        visitedAt: "2026-11-21T20:00:00.000Z",
        format: "IMAX",
        seat: "G12",
        ticketPriceMinor: 3500,
        currencyCode: "GEL",
        manualCinemaName: "Cavea Galleria",
        city: "Tbilisi",
        visibility: "PUBLIC",
        shareLocation: true,
      })
      .expect(201);

    await request(app)
      .put(`/v1/me/watch-history/${titleId}`)
      .set("Authorization", `Bearer ${nino.token}`)
      .send({ status: "WATCHED", isFavorite: true })
      .expect(200);
    await request(app)
      .put(`/v1/me/ratings/${titleId}`)
      .set("Authorization", `Bearer ${nino.token}`)
      .send({ score: 4.5 })
      .expect(200);

    // Giorgi follows Rezi, Nino follows Giorgi -> Giorgi is a mutual follower for Nino viewing Rezi!
    await request(app)
      .post(`/v1/social/follow/${rezi.userId}`)
      .set("Authorization", `Bearer ${giorgi.token}`)
      .expect(204);
    await request(app)
      .post(`/v1/social/follow/${giorgi.userId}`)
      .set("Authorization", `Bearer ${nino.token}`)
      .expect(204);

    // Nino loads Rezi's rich public profile showcase
    const showcase = await request(app)
      .get("/v1/social/profiles/rezi_cine/showcase")
      .set("Authorization", `Bearer ${nino.token}`)
      .expect(200);

    expect(showcase.body.canViewFullProfile).toBe(true);
    expect(showcase.body.profile.accentTheme).toBe("rose");
    expect(showcase.body.allTimeFour.length).toBe(1);
    expect(showcase.body.allTimeFour[0].isPinned).toBe(true);
    expect(showcase.body.tasteFingerprint.archetype).toBeTruthy();
    expect(showcase.body.tasteMatch.compatibilityPct).toBeGreaterThanOrEqual(70);
    expect(showcase.body.tasteMatch.sharedFavorites.length).toBe(1);
    expect(showcase.body.mutualFollowers.map((m: { username: string }) => m.username)).toEqual(["giorgi_cine"]);
    expect(showcase.body.reviews.length).toBe(1);
    expect(showcase.body.publicCollections.length).toBe(1);
    expect(showcase.body.passport.recentPublicStubs.length).toBe(1);
    expect(showcase.body.passport.recentPublicStubs[0].seat).toBeNull();
    expect(showcase.body.passport.recentPublicStubs[0].cinemaName).toBe("Cavea Galleria");

    // Followers endpoint returns Giorgi
    const followers = await request(app)
      .get("/v1/social/profiles/rezi_cine/followers")
      .set("Authorization", `Bearer ${nino.token}`)
      .expect(200);
    expect(followers.body.items.map((u: { username: string }) => u.username)).toEqual(["giorgi_cine"]);

    // When Rezi goes private, non-follower Nino sees locked showcase
    await request(app)
      .patch("/v1/me/profile")
      .set("Authorization", `Bearer ${rezi.token}`)
      .send({ isPrivate: true })
      .expect(200);

    const locked = await request(app)
      .get("/v1/social/profiles/rezi_cine/showcase")
      .set("Authorization", `Bearer ${nino.token}`)
      .expect(200);
    expect(locked.body.canViewFullProfile).toBe(false);
    expect(locked.body.reviews).toEqual([]);
    expect(locked.body.allTimeFour).toEqual([]);
  });
});
