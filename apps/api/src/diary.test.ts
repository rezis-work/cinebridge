import "reflect-metadata";
import sharp from "sharp";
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

async function createSampleJpegWithExif(): Promise<Buffer> {
  return sharp({
    create: { width: 240, height: 180, channels: 3, background: { r: 210, g: 160, b: 90 } },
  })
    .jpeg()
    .withExif({
      IFD0: {
        Make: "PrivateCamera",
        Model: "GPSPhone16",
      },
    })
    .toBuffer();
}

async function createSamplePngTicket(): Promise<Buffer> {
  return sharp({
    create: { width: 240, height: 360, channels: 3, background: { r: 255, g: 255, b: 255 } },
  })
    .png()
    .toBuffer();
}

async function createDiaryHarness(maxUploadBytes = 10 * 1024 * 1024) {
  const env = parseApiEnv({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    DATABASE_URL: "postgresql://unused:unused@localhost:5433/unused",
    REDIS_URL: "redis://localhost:6380",
    CORS_ORIGINS: "http://localhost:3000",
    SESSION_TOKEN_PEPPER: "diary-test-pepper-at-least-16-chars",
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

  const clock = new FakeClock(new Date("2026-11-24T12:00:00.000Z"));
  const outboxRepo = new InMemoryOutboxEventRepository();
  const userRepo = new InMemoryUserRepository(outboxRepo);
  const sessionRepo = new InMemorySessionRepository();
  const auditRepo = new InMemoryAuditEventRepository();
  const catalogRepo = new InMemoryCatalogRepository();
  const providerOpsRepo = new InMemoryProviderOpsRepository();
  const personalLibraryRepo = new InMemoryPersonalLibraryRepository(catalogRepo);
  const collectionRepo = new InMemoryCollectionRepository(catalogRepo, userRepo);
  const diaryRepo = new InMemoryDiaryRepository(catalogRepo, userRepo);
  const storage = new InMemoryStorageProvider(clock);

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
    storageProvider: storage,
    storageConfig: {
      privateBucket: "cinebridge-private",
      signedUrlTtlSeconds: 120,
      maxUploadBytes,
    },
    cacheService: new InMemoryCacheService(),
    movieProviders: [new TmdbMovieMetadataProvider({ apiKey: "diary-test-key", fetchFn: tmdbFetch })],
    tvProviders: [],
    passwordHasher: new FastPasswordHasher(),
    tokenService: new InMemoryTokenService(env.SESSION_TOKEN_PEPPER),
    clock,
    logger: new SilentLogger(),
    healthChecker: new InMemoryHealthChecker(),
  });

  const app = createExpressApp(container, env, pino);

  // Seed catalog
  const adminSignup = await request(app).post("/v1/auth/signup").send({
    email: "diary-admin@cinebridge.test",
    password: "DiaryAdminPassword2026!",
    username: "diary_admin",
    displayName: "Admin",
  });
  userRepo.setRole(adminSignup.body.user.id as string, "ADMIN", true);
  await request(app)
    .post("/v1/admin/sync")
    .set("Authorization", `Bearer ${adminSignup.body.session.accessToken}`)
    .send({ providerId: "tmdb", mode: "trending", limit: 10 });

  const titles = (await request(app).get("/v1/catalog/titles?limit=10")).body.items as Array<{
    id: string;
    canonicalTitle: string;
    releaseYear: number;
  }>;
  const dune2021 = titles.find((t) => t.canonicalTitle === "Dune" && t.releaseYear === 2021)!;
  const interstellar = titles.find((t) => t.canonicalTitle === "Interstellar")!;

  const signUp = async (username: string) => {
    const res = await request(app).post("/v1/auth/signup").send({
      email: `${username}@cinebridge.test`,
      password: "DiaryUserPassword2026!",
      username,
      displayName: username,
    });
    return {
      userId: res.body.user.id as string,
      token: res.body.session.accessToken as string,
      username,
    };
  };

  return { app, clock, storage, signUp, dune2021, interstellar };
}

describe("Phase 4: Cinema Visit Diary MVP, Secure Media Pipeline & Privacy Safeguards", () => {
  it("passes the Spec Page 05 'Dune cinema memory' scenario without leaking ticket, seat, or spending", async () => {
    const { app, clock, storage, signUp, dune2021 } = await createDiaryHarness();
    const nino = await signUp("nino_tbilisi");
    const stranger = await signUp("public_viewer");

    // 1. Add Georgian cinema venue (no booking partner needed)
    const cinemaRes = await request(app)
      .post("/v1/cinemas")
      .set("Authorization", `Bearer ${nino.token}`)
      .send({
        name: "Cavea Galleria Tbilisi",
        city: "Tbilisi",
        countryCode: "GE",
        latitude: 41.7008,
        longitude: 44.8005,
      });
    expect(cinemaRes.status).toBe(201);
    const cinemaId = cinemaRes.body.id as string;

    // 2. Create two collections ("Cinema with friends" and "2026 Cinema Diary")
    const col1 = await request(app)
      .post("/v1/collections")
      .set("Authorization", `Bearer ${nino.token}`)
      .send({ name: "Cinema with friends", type: "SHARED", visibility: "FRIENDS" });
    const col2 = await request(app)
      .post("/v1/collections")
      .set("Authorization", `Bearer ${nino.token}`)
      .send({ name: "2026 Cinema Diary", type: "CINEMA_MEMORIES", visibility: "PRIVATE" });

    // 3. Log Saturday screening of Dune, rated 4.5/5, saved in both collections
    const visitRes = await request(app)
      .post("/v1/cinema-visits")
      .set("Authorization", `Bearer ${nino.token}`)
      .send({
        titleId: dune2021.id,
        cinemaId,
        visitedAt: "2026-09-12T19:30:00.000Z",
        timezone: "Asia/Tbilisi",
        auditorium: "Hall 1 IMAX",
        seat: "Row G, Seat 14",
        format: "IMAX",
        ticketPriceMinor: 2900,
        currencyCode: "GEL",
        occasion: "Saturday screening",
        personalRating: 4.5,
        story: "Unforgettable desert soundscape in IMAX!",
        privateNotes: "Paid via TBC card, parked on floor -2",
        privateTags: ["tbilisi", "imax-weekend"],
        visibility: "PUBLIC",
        shareSpending: false,
        shareLocation: false,
        collectionIds: [col1.body.id, col2.body.id],
      });
    expect(visitRes.status).toBe(201);
    const visitId = visitRes.body.id as string;

    // Verify visit is linked in both collections
    const col1Detail = await request(app)
      .get(`/v1/collections/${col1.body.id}`)
      .set("Authorization", `Bearer ${nino.token}`);
    const col2Detail = await request(app)
      .get(`/v1/collections/${col2.body.id}`)
      .set("Authorization", `Bearer ${nino.token}`);
    expect(col1Detail.body.items).toHaveLength(1);
    expect(col2Detail.body.items).toHaveLength(1);

    // 4. Upload a personal photo (EXIF stripped, approved public cover) AND an unredacted ticket (private original)
    const jpegBuf = await createSampleJpegWithExif();
    const photoRes = await request(app)
      .post(`/v1/cinema-visits/${visitId}/media`)
      .set("Authorization", `Bearer ${nino.token}`)
      .send({
        kind: "PHOTO",
        mimeType: "image/jpeg",
        dataBase64: jpegBuf.toString("base64"),
        caption: "Lobby poster before the show",
        isCover: true,
        approvedForPublicCover: true,
      });
    expect(photoRes.status).toBe(201);
    expect(photoRes.body.exifStripped).toBe(true);
    expect(photoRes.body.malwareScanStatus).toBe("CLEAN");

    // Verify sanitized derivative stored in private bucket has ZERO EXIF
    const storedSanitized = await storage.getObject(
      "cinebridge-private",
      photoRes.body.sanitizedStorageKey as string,
    );
    expect(storedSanitized).not.toBeNull();
    expect(storedSanitized!.toString("latin1")).not.toContain("GPSPhone16");

    const ticketBuf = await createSamplePngTicket();
    // Attempting to approve unredacted ticket for public cover MUST be rejected
    const badTicketApprove = await request(app)
      .post(`/v1/cinema-visits/${visitId}/media`)
      .set("Authorization", `Bearer ${nino.token}`)
      .send({
        kind: "TICKET",
        mimeType: "image/png",
        dataBase64: ticketBuf.toString("base64"),
        approvedForPublicCover: true,
        redactTicket: false,
      });
    expect(badTicketApprove.status).toBe(400);

    // Upload private unredacted ticket (succeeds, remains strictly private)
    const ticketRes = await request(app)
      .post(`/v1/cinema-visits/${visitId}/media`)
      .set("Authorization", `Bearer ${nino.token}`)
      .send({
        kind: "TICKET",
        mimeType: "image/png",
        dataBase64: ticketBuf.toString("base64"),
        caption: "My IMAX stub",
        approvedForPublicCover: false,
        redactTicket: false,
      });
    expect(ticketRes.status).toBe(201);
    expect(ticketRes.body.redactionStatus).toBe("PENDING");

    // 5. Public viewer fetches the visit -> strict PublicVisitCardDTO!
    const publicView = await request(app)
      .get(`/v1/cinema-visits/${visitId}`)
      .set("Authorization", `Bearer ${stranger.token}`);
    expect(publicView.status).toBe(200);
    expect(publicView.body.projection).toBe("public");
    expect(publicView.body.visit.personalRating).toBe(4.5);
    expect(publicView.body.visit.approvedCoverMediaId).toBe(photoRes.body.id);
    expect(publicView.body.visit.approvedCoverUrl).toBeTruthy();

    const serializedPublic = JSON.stringify(publicView.body);
    expect(serializedPublic).not.toContain("Row G");
    expect(serializedPublic).not.toContain("2900");
    expect(serializedPublic).not.toContain("TBC card");
    expect(serializedPublic).not.toContain("Cavea Galleria"); // shareLocation is false!
    expect(serializedPublic).not.toContain(ticketRes.body.id);

    // 6. Unauthorized viewer CANNOT obtain signed URL for original photo or unredacted ticket!
    const blockedOrig = await request(app)
      .get(`/v1/cinema-visits/${visitId}/media/${ticketRes.body.id}/signed-url?variant=original`)
      .set("Authorization", `Bearer ${stranger.token}`);
    expect(blockedOrig.status).toBe(403);

    const blockedTicketSan = await request(app)
      .get(`/v1/cinema-visits/${visitId}/media/${ticketRes.body.id}/signed-url?variant=sanitized`)
      .set("Authorization", `Bearer ${stranger.token}`);
    expect(blockedTicketSan.status).toBe(403);

    // 7. Signed URLs expire cleanly after TTL (120s)
    const coverUrl = publicView.body.visit.approvedCoverUrl as string;
    expect(storage.verifySignedUrl(coverUrl).valid).toBe(true);
    clock.advanceSeconds(121);
    expect(storage.verifySignedUrl(coverUrl)).toEqual({ valid: false, reason: "expired" });
  });

  it("supports repeat screenings, companion consent, diary stats, malware/size rejection, and safe collection tombstoning on delete", async () => {
    const { app, signUp, dune2021, interstellar } = await createDiaryHarness(50_000);
    const alice = await signUp("alice_diary");
    const friend = await signUp("dato_companion");

    const diaryCol = await request(app)
      .post("/v1/collections")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ name: "Cinema Trips 2026", type: "CINEMA_MEMORIES", visibility: "PRIVATE" });
    const colId = diaryCol.body.id as string;

    // Log TWO separate screenings of Dune + ONE screening of Interstellar
    const v1 = await request(app)
      .post("/v1/cinema-visits")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({
        titleId: dune2021.id,
        manualCinemaName: "Amirani Cinema",
        city: "Tbilisi",
        countryCode: "GE",
        visitedAt: "2026-03-01T18:00:00.000Z",
        format: "TWO_D",
        ticketPriceMinor: 1800,
        currencyCode: "GEL",
        visibility: "PUBLIC",
        collectionIds: [colId],
      });
    const v2 = await request(app)
      .post("/v1/cinema-visits")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({
        titleId: dune2021.id,
        manualCinemaName: "Amirani Cinema",
        city: "Tbilisi",
        countryCode: "GE",
        visitedAt: "2026-03-10T21:00:00.000Z",
        format: "IMAX",
        ticketPriceMinor: 2600,
        currencyCode: "GEL",
        collectionIds: [colId],
      });
    const v3 = await request(app)
      .post("/v1/cinema-visits")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({
        titleId: interstellar.id,
        manualCinemaName: "Apollo Batumi",
        city: "Batumi",
        countryCode: "GE",
        visitedAt: "2026-04-05T19:00:00.000Z",
        format: "TWO_D",
        ticketPriceMinor: 1500,
        currencyCode: "GEL",
        collectionIds: [colId],
      });

    expect(v1.status).toBe(201);
    expect(v2.status).toBe(201);
    expect(v3.status).toBe(201);
    expect(v1.body.id).not.toBe(v2.body.id);

    // Diary stats accurately aggregate repeat visits, distinct films, distinct cinemas, and GEL spending
    const stats = await request(app)
      .get("/v1/cinema-visits/stats")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(stats.status).toBe(200);
    expect(stats.body.totalVisits).toBe(3);
    expect(stats.body.distinctFilms).toBe(2);
    expect(stats.body.distinctCinemas).toBe(2);
    expect(stats.body.mostVisitedVenue.name).toBe("Amirani Cinema");
    expect(stats.body.mostVisitedVenue.visits).toBe(2);
    expect(stats.body.spendingByCurrency).toEqual([
      { currencyCode: "GEL", totalMinor: 5900, visitCount: 3 },
    ]);

    // Companion consent flow: invite friend -> hidden before accept -> visible after accept
    await request(app)
      .post(`/v1/cinema-visits/${v1.body.id}/invites`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ username: friend.username });

    const beforeConsent = await request(app).get(`/v1/cinema-visits/${v1.body.id}`);
    expect(beforeConsent.body.visit.consentedCompanions).toHaveLength(0);

    // Friend logs their own independent visit & accepts invite linking it
    const friendVisit = await request(app)
      .post("/v1/cinema-visits")
      .set("Authorization", `Bearer ${friend.token}`)
      .send({
        titleId: dune2021.id,
        manualCinemaName: "Amirani Cinema",
        visitedAt: "2026-03-01T18:00:00.000Z",
        personalRating: 5.0,
        privateNotes: "My own independent rating!",
      });
    await request(app)
      .post(`/v1/cinema-visits/${v1.body.id}/invites/respond`)
      .set("Authorization", `Bearer ${friend.token}`)
      .send({ accept: true, linkedVisitId: friendVisit.body.id });

    const afterConsent = await request(app).get(`/v1/cinema-visits/${v1.body.id}`);
    expect(afterConsent.body.visit.consentedCompanions).toHaveLength(1);
    expect(afterConsent.body.visit.consentedCompanions[0].userId).toBe(friend.userId);

    // Oversized upload (> 50_000 bytes in this harness) and EICAR malware payload are rejected
    const oversized = Buffer.alloc(60_000, 0xff);
    const tooBigRes = await request(app)
      .post(`/v1/cinema-visits/${v1.body.id}/media`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({
        kind: "PHOTO",
        mimeType: "image/jpeg",
        dataBase64: oversized.toString("base64"),
      });
    expect(tooBigRes.status).toBe(400);

    const malwareRes = await request(app)
      .post(`/v1/cinema-visits/${v1.body.id}/media`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({
        kind: "PHOTO",
        mimeType: "image/jpeg",
        dataBase64: Buffer.from(
          "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*",
        ).toString("base64"),
      });
    expect(malwareRes.status).toBe(400);

    // Deleting v2 tombstones its linked CollectionItem cleanly; collection retains v1 and v3 intact
    const delRes = await request(app)
      .delete(`/v1/cinema-visits/${v2.body.id}`)
      .set("Authorization", `Bearer ${alice.token}`);
    expect(delRes.status).toBe(204);

    const colAfterDelete = await request(app)
      .get(`/v1/collections/${colId}`)
      .set("Authorization", `Bearer ${alice.token}`);
    expect(colAfterDelete.status).toBe(200);
    expect(colAfterDelete.body.items).toHaveLength(2);
    expect(
      (colAfterDelete.body.items as Array<{ cinemaVisitId: string }>).some(
        (i) => i.cinemaVisitId === v2.body.id,
      ),
    ).toBe(false);
  });
});
