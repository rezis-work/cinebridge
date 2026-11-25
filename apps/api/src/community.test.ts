import "reflect-metadata";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { parseApiEnv } from "@cinebridge/config";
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

async function createCommunityHarness() {
  const env = parseApiEnv({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    DATABASE_URL: "postgresql://unused:unused@localhost:5433/unused",
    REDIS_URL: "redis://localhost:6380",
    CORS_ORIGINS: "http://localhost:3000",
    SESSION_TOKEN_PEPPER: "phase10-community-pepper-at-least-16-chars",
    ADMIN_REQUIRE_MFA: "false",
    COMMERCIAL_MODE: "false",
  });

  const tmdbFetch: FetchLike = async (url) => {
    if (String(url).includes("/trending/movie/week")) {
      return jsonRes({ results: [TMDB_FIXTURES.interstellarDetail] });
    }
    return jsonRes({}, 404);
  };

  const clock = new FakeClock(new Date("2026-11-25T15:00:00.000Z"));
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
    developerRepository: new InMemoryDeveloperRepository(catalogRepo),
    communityRepository: new InMemoryCommunityRepository(userRepo),
    storageProvider: new InMemoryStorageProvider(clock),
    cacheService: new InMemoryCacheService(),
    movieProviders: [new TmdbMovieMetadataProvider({ apiKey: "p10-key", fetchFn: tmdbFetch })],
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
      password: "CommunityPassword2026!",
      username,
      displayName: username.toUpperCase(),
    });
    const userId = res.body.user.id as string;
    if (role) userRepo.setRole(userId, role, true);
    return { userId, token: res.body.session.accessToken as string };
  }

  const admin = await signup("comm_admin", "ADMIN");
  await request(app)
    .post("/v1/admin/sync")
    .set("Authorization", `Bearer ${admin.token}`)
    .send({ providerId: "tmdb", mode: "trending", limit: 5 });
  const titleId = (await request(app).get("/v1/catalog/titles")).body.items[0].id as string;

  return { app, signup, titleId };
}

describe("Phase 10: Film Clubs, Movie Night Outing Planner, Polls, Bilingual Milestones & Locales", () => {
  it("supports public/private film clubs, anti-IDOR isolation, joining, and spoiler-aware discussions", async () => {
    const { app, signup, titleId } = await createCommunityHarness();
    const founder = await signup("club_founder");
    const member = await signup("club_member");

    // Locales endpoint advertises EN + KA (ქართული)
    const locales = await request(app).get("/v1/locales").expect(200);
    expect(locales.body.locales.map((l: { code: string }) => l.code)).toEqual(["en", "ka"]);

    // Public club
    const pubClub = await request(app)
      .post("/v1/clubs")
      .set("Authorization", `Bearer ${founder.token}`)
      .send({
        name: "Tbilisi IMAX Society",
        description: "Weekly theatrical screenings in Tbilisi",
        visibility: "PUBLIC",
        focusGenres: ["Sci-Fi", "Drama"],
      })
      .expect(201);
    expect(pubClub.body.memberCount).toBe(1);
    expect(pubClub.body.viewerRole).toBe("OWNER");

    // Private club is invisible to non-members (anti-IDOR 404)
    const privClub = await request(app)
      .post("/v1/clubs")
      .set("Authorization", `Bearer ${founder.token}`)
      .send({ name: "Secret Jury", visibility: "PRIVATE" })
      .expect(201);

    await request(app)
      .get(`/v1/clubs/${privClub.body.id}`)
      .set("Authorization", `Bearer ${member.token}`)
      .expect(404);

    // Non-member cannot post discussion until joining
    await request(app)
      .post(`/v1/clubs/${pubClub.body.id}/discussions`)
      .set("Authorization", `Bearer ${member.token}`)
      .send({ topic: "Premature post", body: "Not joined yet" })
      .expect(403);

    // Join public club -> post scheduled spoiler-marked discussion
    const joined = await request(app)
      .post(`/v1/clubs/${pubClub.body.id}/join`)
      .set("Authorization", `Bearer ${member.token}`)
      .expect(200);
    expect(joined.body.memberCount).toBe(2);

    const disc = await request(app)
      .post(`/v1/clubs/${pubClub.body.id}/discussions`)
      .set("Authorization", `Bearer ${member.token}`)
      .send({
        titleId,
        topic: "Interstellar 10th Anniversary Deep Dive",
        body: "Let's discuss the docking sequence and time dilation.",
        scheduledFor: "2026-12-01T19:00:00.000Z",
        containsSpoilers: true,
      })
      .expect(201);
    expect(disc.body.containsSpoilers).toBe(true);
  });

  it("supports Movie Night Outings, venue/date polls, RSVP, host confirmation & bilingual milestones", async () => {
    const { app, signup, titleId } = await createCommunityHarness();
    const host = await signup("outing_host");
    const friend = await signup("outing_friend");

    const club = await request(app)
      .post("/v1/clubs")
      .set("Authorization", `Bearer ${host.token}`)
      .send({ name: "Friday Cinema Crew", visibility: "PUBLIC" })
      .expect(201);

    // Create outing with legal viewing mode
    const outing = await request(app)
      .post("/v1/outings")
      .set("Authorization", `Bearer ${host.token}`)
      .send({
        clubId: club.body.id,
        titleId,
        name: "Friday IMAX Night",
        venueShortlist: ["Cavea Galleria", "Amirani Cinema"],
        proposedDates: ["2026-12-04", "2026-12-05"],
        legalWatchMode: "IN_THEATER",
      })
      .expect(201);
    expect(outing.body.status).toBe("PLANNING");
    expect(outing.body.legalWatchMode).toBe("IN_THEATER");

    // Host creates venue poll; both host & friend vote
    const poll = await request(app)
      .post(`/v1/outings/${outing.body.id}/polls`)
      .set("Authorization", `Bearer ${host.token}`)
      .send({
        question: "Which cinema hall?",
        kind: "VENUE",
        options: ["Cavea Galleria", "Amirani Cinema"],
      })
      .expect(201);

    await request(app)
      .post(`/v1/outings/${outing.body.id}/polls/${poll.body.id}/vote`)
      .set("Authorization", `Bearer ${host.token}`)
      .send({ optionIndex: 0 })
      .expect(200);

    const vote2 = await request(app)
      .post(`/v1/outings/${outing.body.id}/polls/${poll.body.id}/vote`)
      .set("Authorization", `Bearer ${friend.token}`)
      .send({ optionIndex: 0 })
      .expect(200);
    expect(vote2.body.options[0].votes).toBe(2);

    // Friend RSVPs GOING
    await request(app)
      .post(`/v1/outings/${outing.body.id}/rsvp`)
      .set("Authorization", `Bearer ${friend.token}`)
      .send({ rsvpStatus: "GOING" })
      .expect(200);

    // Non-host cannot confirm outing (403)
    await request(app)
      .post(`/v1/outings/${outing.body.id}/confirm`)
      .set("Authorization", `Bearer ${friend.token}`)
      .send({
        confirmedDate: "2026-12-04T20:00:00.000Z",
        confirmedVenue: "Cavea Galleria",
      })
      .expect(403);

    // Host confirms date & venue
    const confirmed = await request(app)
      .post(`/v1/outings/${outing.body.id}/confirm`)
      .set("Authorization", `Bearer ${host.token}`)
      .send({
        confirmedDate: "2026-12-04T20:00:00.000Z",
        confirmedVenue: "Cavea Galleria",
      })
      .expect(200);
    expect(confirmed.body.status).toBe("CONFIRMED");
    expect(confirmed.body.confirmedVenue).toBe("Cavea Galleria");

    // Log a cinema visit -> verify bilingual milestones reflect earned badges
    await request(app)
      .post("/v1/cinema-visits")
      .set("Authorization", `Bearer ${host.token}`)
      .send({
        titleId,
        visitedAt: "2026-12-04T20:00:00.000Z",
        format: "IMAX",
      })
      .expect(201);

    const milestones = await request(app)
      .get("/v1/me/milestones")
      .set("Authorization", `Bearer ${host.token}`)
      .expect(200);
    expect(milestones.body.optInNonSpammy).toBe(true);
    expect(milestones.body.earnedCount).toBeGreaterThanOrEqual(2);
    const stubBadge = (
      milestones.body.badges as Array<{ code: string; earned: boolean; nameKa: string }>
    ).find((b) => b.code === "FIRST_CINEMA_STUB");
    expect(stubBadge?.earned).toBe(true);
    expect(stubBadge?.nameKa).toContain("კინობილეთი");
  });
});
