import "reflect-metadata";
import { randomUUID } from "node:crypto";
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

async function createLibraryHarness() {
  const env = parseApiEnv({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    DATABASE_URL: "postgresql://unused:unused@localhost:5433/unused",
    REDIS_URL: "redis://localhost:6380",
    CORS_ORIGINS: "http://localhost:3000",
    SESSION_TOKEN_PEPPER: "library-test-pepper-at-least-16-chars",
    ADMIN_REQUIRE_MFA: "false",
    COMMERCIAL_MODE: "false",
  });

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
    if (target.includes("/search/shows")) return jsonRes([{ show: TVMAZE_FIXTURES.darkDetail }]);
    return jsonRes({}, 404);
  };

  const clock = new FakeClock(new Date("2026-11-24T12:00:00.000Z"));
  const outboxRepo = new InMemoryOutboxEventRepository();
  const userRepo = new InMemoryUserRepository(outboxRepo);
  const sessionRepo = new InMemorySessionRepository();
  const auditRepo = new InMemoryAuditEventRepository();
  const catalogRepo = new InMemoryCatalogRepository();
  const providerOpsRepo = new InMemoryProviderOpsRepository();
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
    cacheService: new InMemoryCacheService(),
    movieProviders: [new TmdbMovieMetadataProvider({ apiKey: "test-key", fetchFn: tmdbFetch })],
    tvProviders: [new TvMazeProvider({ fetchFn: tvmazeFetch })],
    passwordHasher: new FastPasswordHasher(),
    tokenService: new InMemoryTokenService(env.SESSION_TOKEN_PEPPER),
    clock,
    logger: new SilentLogger(),
    healthChecker: new InMemoryHealthChecker(),
  });

  const app = createExpressApp(container, env, pino);

  // Seed admin + catalog titles (Interstellar, Dune 2021, Dune 1984, Dark)
  const adminSignup = await request(app).post("/v1/auth/signup").send({
    email: "admin@cinebridge.test",
    password: "AdminPassword2026!",
    username: "admin_seed",
    displayName: "Admin",
  });
  userRepo.setRole(adminSignup.body.user.id as string, "ADMIN", true);
  const adminToken = adminSignup.body.session.accessToken as string;

  await request(app)
    .post("/v1/admin/sync")
    .set("Authorization", `Bearer ${adminToken}`)
    .send({ providerId: "tmdb", mode: "trending", limit: 10 });
  await request(app)
    .post("/v1/admin/sync")
    .set("Authorization", `Bearer ${adminToken}`)
    .send({ providerId: "tvmaze", mode: "search", query: "Dark", limit: 5 });

  const catalogRes = await request(app).get("/v1/catalog/titles?limit=20");
  const titles = catalogRes.body.items as Array<{
    id: string;
    canonicalTitle: string;
    releaseYear: number;
    type: string;
  }>;

  const interstellar = titles.find((t) => t.canonicalTitle === "Interstellar")!;
  const dune2021 = titles.find((t) => t.canonicalTitle === "Dune" && t.releaseYear === 2021)!;
  const dark = titles.find((t) => t.canonicalTitle === "Dark")!;

  const signUpUser = async (username: string) => {
    const res = await request(app).post("/v1/auth/signup").send({
      email: `${username}@cinebridge.test`,
      password: "UserPassword2026!",
      username,
      displayName: username,
    });
    return {
      userId: res.body.user.id as string,
      token: res.body.session.accessToken as string,
      username,
    };
  };

  return { app, signUpUser, interstellar, dune2021, dark };
}

describe("Phase 3: Personal Library, First-Class Collections & Anti-IDOR Security Matrix", () => {
  it("manages watch history, separate ratings, episode check-ins, stats, first-party export, and manual import", async () => {
    const { app, signUpUser, interstellar, dune2021, dark } = await createLibraryHarness();
    const alice = await signUpUser("alice_cine");
    const bob = await signUpUser("bob_cine");

    // 1. Watch entry & separate rating
    const watchRes = await request(app)
      .put(`/v1/me/watch-history/${interstellar.id}`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({
        status: "WATCHED",
        isFavorite: true,
        rewatchCount: 2,
        watchedAt: "2026-05-10T20:00:00.000Z",
        notes: "IMAX screening blew my mind",
      });
    expect(watchRes.status).toBe(200);
    expect(watchRes.body.isFavorite).toBe(true);

    const ratingRes = await request(app)
      .put(`/v1/me/ratings/${interstellar.id}`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ score: 4.5 });
    expect(ratingRes.status).toBe(200);
    expect(ratingRes.body.score).toBe(4.5);

    // Invalid rating increment rejected
    const badRating = await request(app)
      .put(`/v1/me/ratings/${interstellar.id}`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ score: 4.3 });
    expect(badRating.status).toBe(400);

    // 2. Episode check-ins & series progress (Dark has 2 episodes in S1)
    const seasonsRes = await request(app).get(`/v1/series/${dark.id}/seasons`);
    const ep1 = seasonsRes.body.seasons[0].episodes[0].id as string;
    const ep2 = seasonsRes.body.seasons[0].episodes[1].id as string;

    const p1 = await request(app)
      .post(`/v1/series/${dark.id}/episodes/${ep1}/check-in`)
      .set("Authorization", `Bearer ${alice.token}`);
    expect(p1.status).toBe(200);
    expect(p1.body.watchedEpisodes).toBe(1);
    expect(p1.body.totalEpisodes).toBe(2);
    expect(p1.body.percentComplete).toBe(50);
    expect(p1.body.nextEpisodeId).toBe(ep2);

    const p2 = await request(app)
      .post(`/v1/series/${dark.id}/episodes/${ep2}/check-in`)
      .set("Authorization", `Bearer ${alice.token}`);
    expect(p2.status).toBe(200);
    expect(p2.body.completed).toBe(true);
    expect(p2.body.nextEpisodeId).toBeNull();

    // 3. Stats & First-party-only export (zero restricted third-party fields)
    const statsRes = await request(app)
      .get("/v1/me/watch-history/stats")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.favoritesCount).toBe(1);
    expect(statsRes.body.averageRating).toBe(4.5);
    expect(statsRes.body.distinctCountries).toEqual(expect.arrayContaining(["US", "GB"]));

    const exportRes = await request(app)
      .get("/v1/me/watch-history/export")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(exportRes.status).toBe(200);
    expect(exportRes.body.firstPartyOnly).toBe(true);
    expect(exportRes.body.entries).toHaveLength(1);
    expect(exportRes.body.entries[0].overview).toBeUndefined();
    expect(exportRes.body.entries[0].posterUrl).toBeUndefined();

    // 4. Bob's watch history is strictly isolated from Alice's
    const bobHistory = await request(app)
      .get("/v1/me/watch-history")
      .set("Authorization", `Bearer ${bob.token}`);
    expect(bobHistory.status).toBe(200);
    expect(bobHistory.body.items).toHaveLength(0);

    // 5. Manual import matches canonical catalog by title + year
    const importRes = await request(app)
      .post("/v1/me/watch-history/import")
      .set("Authorization", `Bearer ${bob.token}`)
      .send({
        entries: [
          { title: "Dune", releaseYear: 2021, status: "WATCHED", rating: 5.0 },
          { title: "Nonexistent Film XYZ", releaseYear: 1999, status: "WATCHED" },
        ],
      });
    expect(importRes.status).toBe(200);
    expect(importRes.body.imported).toBe(1);
    expect(importRes.body.skipped).toBe(1);

    const bobAfterImport = await request(app)
      .get("/v1/me/watch-history")
      .set("Authorization", `Bearer ${bob.token}`);
    expect(bobAfterImport.body.items[0].titleId).toBe(dune2021.id);
    expect(bobAfterImport.body.items[0].rating).toBe(5);
  });

  it("passes the spec Page 04 acceptance scenario (Cinema Trips 2026: repeat screenings, reorder, invite viewer, switch to PRIVATE revokes access)", async () => {
    const { app, signUpUser, dune2021, interstellar } = await createLibraryHarness();
    const owner = await signUpUser("nino_diary");
    const friend = await signUpUser("dato_friend");

    // Create "Cinema Trips 2026" as FRIENDS visibility
    const createCol = await request(app)
      .post("/v1/collections")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        name: "Cinema Trips 2026",
        type: "CINEMA_MEMORIES",
        visibility: "FRIENDS",
      });
    expect(createCol.status).toBe(201);
    const colId = createCol.body.id as string;

    // Add 3 separate visits including TWO screenings of the same film (Dune 2021)
    const visit1 = await request(app)
      .post(`/v1/collections/${colId}/items`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        targetType: "CINEMA_VISIT",
        titleId: dune2021.id,
        cinemaVisitId: randomUUID(),
        note: "Opening night IMAX",
      });
    const visit2 = await request(app)
      .post(`/v1/collections/${colId}/items`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        targetType: "CINEMA_VISIT",
        titleId: dune2021.id,
        cinemaVisitId: randomUUID(),
        note: "Rewatch with friends in Tbilisi",
      });
    const visit3 = await request(app)
      .post(`/v1/collections/${colId}/items`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        targetType: "CINEMA_VISIT",
        titleId: interstellar.id,
        cinemaVisitId: randomUUID(),
        note: "Anniversary re-release",
      });
    expect(visit1.status).toBe(201);
    expect(visit2.status).toBe(201);
    expect(visit3.status).toBe(201);

    // Reorder items (3 -> 1 -> 2)
    const reorderRes = await request(app)
      .put(`/v1/collections/${colId}/items/reorder`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ itemIds: [visit3.body.id, visit1.body.id, visit2.body.id] });
    expect(reorderRes.status).toBe(200);
    expect((reorderRes.body.items as Array<{ id: string }>).map((i) => i.id)).toEqual([
      visit3.body.id,
      visit1.body.id,
      visit2.body.id,
    ]);

    // Invite friend as VIEWER & friend accepts
    const invite = await request(app)
      .post(`/v1/collections/${colId}/members`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ username: friend.username, role: "VIEWER" });
    expect(invite.status).toBe(201);

    const accept = await request(app)
      .post(`/v1/collections/${colId}/members/respond`)
      .set("Authorization", `Bearer ${friend.token}`)
      .send({ accept: true });
    expect(accept.status).toBe(200);

    // Friend can view, cannot add items
    const friendView = await request(app)
      .get(`/v1/collections/${colId}`)
      .set("Authorization", `Bearer ${friend.token}`);
    expect(friendView.status).toBe(200);
    expect(friendView.body.items).toHaveLength(3);

    const friendCannotEdit = await request(app)
      .post(`/v1/collections/${colId}/items`)
      .set("Authorization", `Bearer ${friend.token}`)
      .send({ targetType: "TITLE", titleId: interstellar.id });
    expect(friendCannotEdit.status).toBe(403);

    // Owner changes visibility to PRIVATE -> friend's access is revoked immediately; owner's visits & notes intact
    const makePrivate = await request(app)
      .patch(`/v1/collections/${colId}`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ visibility: "PRIVATE" });
    expect(makePrivate.status).toBe(200);

    const friendRevoked = await request(app)
      .get(`/v1/collections/${colId}`)
      .set("Authorization", `Bearer ${friend.token}`);
    expect(friendRevoked.status).toBe(404);

    const ownerStillHasAll = await request(app)
      .get(`/v1/collections/${colId}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(ownerStillHasAll.status).toBe(200);
    expect(ownerStillHasAll.body.items).toHaveLength(3);
    expect(ownerStillHasAll.body.items[0].note).toBe("Anniversary re-release");
  });

  it("evaluates SMART collections, computes CHALLENGE progress, and enforces Anti-IDOR + share-link revocation", async () => {
    const { app, signUpUser, interstellar, dune2021, dark } = await createLibraryHarness();
    const owner = await signUpUser("smart_owner");
    const attacker = await signUpUser("idor_attacker");

    // Seed owner's watch history & ratings
    await request(app)
      .put(`/v1/me/watch-history/${interstellar.id}`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ status: "WATCHED", watchedAt: "2026-03-01T18:00:00.000Z" });
    await request(app)
      .put(`/v1/me/ratings/${interstellar.id}`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ score: 4.5 });

    await request(app)
      .put(`/v1/me/watch-history/${dune2021.id}`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ status: "WATCHED", watchedAt: "2026-04-01T18:00:00.000Z" });
    await request(app)
      .put(`/v1/me/ratings/${dune2021.id}`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ score: 3.0 });

    // 1. SMART collection: Films rated 4+ stars, watched in 2026
    const smartRes = await request(app)
      .post("/v1/collections")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        name: "Top 2026 Watches",
        type: "SMART",
        visibility: "PRIVATE",
        smartFilter: { minRating: 4, watchedYear: 2026, status: "WATCHED" },
      });
    expect(smartRes.status).toBe(201);
    const smartDetail = await request(app)
      .get(`/v1/collections/${smartRes.body.id}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(smartDetail.status).toBe(200);
    expect(smartDetail.body.items).toHaveLength(1);
    expect(smartDetail.body.items[0].titleId).toBe(interstellar.id);

    // 2. CHALLENGE collection: Watch titles from 3 distinct countries (US, GB from Interstellar + DE from Dark)
    const challengeRes = await request(app)
      .post("/v1/collections")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        name: "3 Countries Challenge",
        type: "CHALLENGE",
        visibility: "UNLISTED",
        challengeConfig: { targetCount: 3, metric: "DISTINCT_COUNTRIES" },
      });
    const challengeId = challengeRes.body.id as string;

    await request(app)
      .post(`/v1/collections/${challengeId}/items`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ targetType: "TITLE", titleId: interstellar.id });
    await request(app)
      .post(`/v1/collections/${challengeId}/items`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ targetType: "TITLE", titleId: dark.id });

    // Generate share link & verify anonymous read works
    const shareRes = await request(app)
      .post(`/v1/collections/${challengeId}/share-link`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(shareRes.status).toBe(200);
    const shareToken = shareRes.body.shareToken as string;

    const anonSharedView = await request(app).get(`/v1/collections/shared/${shareToken}`);
    expect(anonSharedView.status).toBe(200);
    expect(anonSharedView.body.challengeProgress.completed).toBe(true);
    expect(anonSharedView.body.challengeProgress.matchedValues).toEqual(["DE", "GB", "US"]);

    // Revoke share link -> anonymous read immediately 404
    const revokeRes = await request(app)
      .delete(`/v1/collections/${challengeId}/share-link`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(revokeRes.status).toBe(204);

    const afterRevoke = await request(app).get(`/v1/collections/shared/${shareToken}`);
    expect(afterRevoke.status).toBe(404);

    // 3. Anti-IDOR checks: attacker cannot access, mutate, share, duplicate, or delete owner's PRIVATE collection
    const privateId = smartRes.body.id as string;
    const [idorRead, idorPatch, idorDelete, idorShare, idorDuplicate, publicFeed] =
      await Promise.all([
        request(app)
          .get(`/v1/collections/${privateId}`)
          .set("Authorization", `Bearer ${attacker.token}`),
        request(app)
          .patch(`/v1/collections/${privateId}`)
          .set("Authorization", `Bearer ${attacker.token}`)
          .send({ name: "Hacked" }),
        request(app)
          .delete(`/v1/collections/${privateId}`)
          .set("Authorization", `Bearer ${attacker.token}`),
        request(app)
          .post(`/v1/collections/${privateId}/share-link`)
          .set("Authorization", `Bearer ${attacker.token}`),
        request(app)
          .post(`/v1/collections/${privateId}/duplicate`)
          .set("Authorization", `Bearer ${attacker.token}`),
        request(app).get("/v1/collections/public"),
      ]);

    expect(idorRead.status).toBe(404);
    expect(idorPatch.status).toBe(403);
    expect(idorDelete.status).toBe(403);
    expect(idorShare.status).toBe(403);
    expect(idorDuplicate.status).toBe(404);
    expect(
      (publicFeed.body.items as Array<{ id: string }>).some(
        (c) => c.id === privateId || c.id === challengeId,
      ),
    ).toBe(false);
  });
});
