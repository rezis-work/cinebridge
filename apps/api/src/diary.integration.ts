import "reflect-metadata";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseApiEnv } from "@cinebridge/config";
import { createPrismaClient, type PrismaClient } from "@cinebridge/db";
import {
  TMDB_FIXTURES,
  TmdbMovieMetadataProvider,
  type FetchLike,
} from "@cinebridge/integrations";
import { FakeClock, InMemoryCacheService, InMemoryStorageProvider } from "@cinebridge/testing";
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

describe("CineBridge Phase 4 Cinema Diary PostgreSQL integration", () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof createExpressApp>;
  const createdUserIds: string[] = [];
  let dune2021Id = "";

  beforeAll(async () => {
    const env = parseApiEnv({
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      DATABASE_URL,
      REDIS_URL: process.env.REDIS_URL ?? "redis://localhost:6380",
      CORS_ORIGINS: "http://localhost:3000",
      SESSION_TOKEN_PEPPER: "diary-pg-integration-pepper-32chars",
      ADMIN_REQUIRE_MFA: "false",
      COMMERCIAL_MODE: "false",
    });

    prisma = createPrismaClient(env.DATABASE_URL);
    await prisma.$connect();

    const tmdbFetch: FetchLike = async (url) => {
      if (String(url).includes("/trending/movie/week")) {
        return jsonRes(TMDB_FIXTURES.trendingMovies);
      }
      return jsonRes({}, 404);
    };

    const { container, pino } = createApiContainer(env, {
      prisma,
      cacheService: new InMemoryCacheService(),
      storageProvider: new InMemoryStorageProvider(new FakeClock()),
      movieProviders: [new TmdbMovieMetadataProvider({ apiKey: "pg-diary-key", fetchFn: tmdbFetch })],
      tvProviders: [],
    });
    app = createExpressApp(container, env, pino);

    const suffix = randomUUID().slice(0, 8);
    const adminRes = await request(app).post("/v1/auth/signup").send({
      email: `diary-adm-${suffix}@cinebridge.test`,
      password: "DiaryAdminPassword2026!",
      username: `dadm_${suffix}`,
      displayName: "Diary Admin",
    });
    const adminId = adminRes.body.user.id as string;
    createdUserIds.push(adminId);
    await prisma.user.update({ where: { id: adminId }, data: { role: "ADMIN" } });

    await request(app)
      .post("/v1/admin/sync")
      .set("Authorization", `Bearer ${adminRes.body.session.accessToken}`)
      .send({ providerId: "tmdb", mode: "trending", limit: 10 });

    const titles = (await request(app).get("/v1/catalog/titles?limit=10")).body.items as Array<{
      id: string;
      canonicalTitle: string;
      releaseYear: number;
    }>;
    dune2021Id = titles.find((t) => t.canonicalTitle === "Dune" && t.releaseYear === 2021)!.id;
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.outboxEvent.deleteMany({ where: { aggregateId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.cinema.deleteMany({});
    await prisma.syncJob.deleteMany({});
    await prisma.providerUsage.deleteMany({});
    await prisma.fieldProvenance.deleteMany({});
    await prisma.title.deleteMany({});
    await prisma.person.deleteMany({});
    await prisma.genre.deleteMany({});
    await prisma.$disconnect();
  });

  it("persists cinema venues, repeat visits, EXIF-stripped & redacted media, companion consent, stats, and collection tombstones in Postgres", async () => {
    const suffix = randomUUID().slice(0, 8);
    const ownerRes = await request(app).post("/v1/auth/signup").send({
      email: `diary-own-${suffix}@cinebridge.test`,
      password: "DiaryOwnerPassword2026!",
      username: `down_${suffix}`,
      displayName: "Nino",
    });
    const friendRes = await request(app).post("/v1/auth/signup").send({
      email: `diary-frd-${suffix}@cinebridge.test`,
      password: "DiaryFriendPassword2026!",
      username: `dfrd_${suffix}`,
      displayName: "Luka",
    });
    createdUserIds.push(ownerRes.body.user.id as string, friendRes.body.user.id as string);
    const ownerToken = ownerRes.body.session.accessToken as string;
    const friendToken = friendRes.body.session.accessToken as string;

    const cinema = await request(app)
      .post("/v1/cinemas")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        name: "Cavea East Point",
        city: "Tbilisi",
        countryCode: "GE",
        latitude: 41.6889,
        longitude: 44.8926,
      });
    expect(cinema.status).toBe(201);

    const col = await request(app)
      .post("/v1/collections")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "2026 Cinema Diary", type: "CINEMA_MEMORIES", visibility: "PRIVATE" });

    // Log 2 screenings of Dune linked to the diary collection
    const visit1 = await request(app)
      .post("/v1/cinema-visits")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        titleId: dune2021Id,
        cinemaId: cinema.body.id,
        visitedAt: "2026-08-01T19:00:00.000Z",
        timezone: "Asia/Tbilisi",
        seat: "D10",
        format: "IMAX",
        ticketPriceMinor: 2800,
        currencyCode: "GEL",
        personalRating: 4.5,
        story: "First IMAX screening",
        privateNotes: "Secret note",
        visibility: "PUBLIC",
        collectionIds: [col.body.id],
      });
    const visit2 = await request(app)
      .post("/v1/cinema-visits")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        titleId: dune2021Id,
        cinemaId: cinema.body.id,
        visitedAt: "2026-08-08T21:00:00.000Z",
        timezone: "Asia/Tbilisi",
        format: "TWO_D",
        ticketPriceMinor: 1900,
        currencyCode: "GEL",
        personalRating: 5.0,
        collectionIds: [col.body.id],
      });
    expect(visit1.status).toBe(201);
    expect(visit2.status).toBe(201);

    // Upload redacted ticket media on visit1
    const ticketPng = await sharp({
      create: { width: 200, height: 300, channels: 3, background: { r: 255, g: 255, b: 255 } },
    })
      .png()
      .toBuffer();

    const redactedTicket = await request(app)
      .post(`/v1/cinema-visits/${visit1.body.id}/media`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        kind: "TICKET",
        mimeType: "image/png",
        dataBase64: ticketPng.toString("base64"),
        redactTicket: true,
        approvedForPublicCover: true,
        isCover: true,
      });
    expect(redactedTicket.status).toBe(201);
    expect(redactedTicket.body.redactionStatus).toBe("REDACTED");
    expect(redactedTicket.body.exifStripped).toBe(true);

    // Invite companion & accept
    await request(app)
      .post(`/v1/cinema-visits/${visit1.body.id}/invites`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ userId: friendRes.body.user.id });
    await request(app)
      .post(`/v1/cinema-visits/${visit1.body.id}/invites/respond`)
      .set("Authorization", `Bearer ${friendToken}`)
      .send({ accept: true });

    // Public projection exposes redacted cover + consented companion, NEVER seat/price/notes
    const publicCard = await request(app).get(`/v1/cinema-visits/${visit1.body.id}`);
    expect(publicCard.status).toBe(200);
    expect(publicCard.body.projection).toBe("public");
    expect(publicCard.body.visit.approvedCoverMediaId).toBe(redactedTicket.body.id);
    expect(publicCard.body.visit.consentedCompanions).toHaveLength(1);
    expect(JSON.stringify(publicCard.body)).not.toContain("Secret note");
    expect(JSON.stringify(publicCard.body)).not.toContain("2800");

    // Delete visit2 -> verify CollectionItem row was tombstoned in Postgres!
    await request(app)
      .delete(`/v1/cinema-visits/${visit2.body.id}`)
      .set("Authorization", `Bearer ${ownerToken}`);

    const tombstonedRow = await prisma.collectionItem.findFirst({
      where: { collectionId: col.body.id, cinemaVisitId: visit2.body.id },
    });
    expect(tombstonedRow?.isTombstoned).toBe(true);

    const stats = await request(app)
      .get("/v1/cinema-visits/stats")
      .set("Authorization", `Bearer ${ownerToken}`);
    expect(stats.body.totalVisits).toBe(1);
    expect(stats.body.visitedVenuesMap).toHaveLength(1);
  });
});
