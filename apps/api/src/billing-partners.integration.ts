import "reflect-metadata";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseApiEnv } from "@cinebridge/config";
import { createPrismaClient, type PrismaClient } from "@cinebridge/db";
import {
  AuthorizedCinemaPartnerProvider,
  GroundedLocalAIProvider,
  InMemoryVectorStoreProvider,
  signPartnerWebhookPayload,
  signStripeWebhookPayload,
  StripePaymentProvider,
} from "@cinebridge/integrations";
import { FakeClock, InMemoryCacheService, InMemoryStorageProvider } from "@cinebridge/testing";
import { createExpressApp } from "./app.js";
import { createApiContainer } from "./container.js";

const DATABASE_URL =
  process.env.DATABASE_URL ??
  "postgresql://cinebridge:cinebridge_dev@localhost:5433/cinebridge?schema=public";

const STRIPE_SECRET = "whsec_pg_billing_secret_32chars_ok";
const PARTNER_SECRET = "whsec_pg_partner_secret_32chars_ok";

describe("CineBridge Phase 8 Billing & Cinema Partner PostgreSQL integration", () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof createExpressApp>;
  const createdUserIds: string[] = [];
  const createdCinemaIds: string[] = [];
  const createdEventIds: string[] = [];

  beforeAll(async () => {
    const env = parseApiEnv({
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      DATABASE_URL,
      REDIS_URL: process.env.REDIS_URL ?? "redis://localhost:6380",
      CORS_ORIGINS: "http://localhost:3000",
      SESSION_TOKEN_PEPPER: "phase8-pg-integration-pepper-32chars",
      ADMIN_REQUIRE_MFA: "false",
      COMMERCIAL_MODE: "false",
      STRIPE_WEBHOOK_SECRET: STRIPE_SECRET,
      PARTNER_WEBHOOK_SECRET: PARTNER_SECRET,
    });

    prisma = createPrismaClient(env.DATABASE_URL);
    await prisma.$connect();

    const { container, pino } = createApiContainer(env, {
      prisma,
      cacheService: new InMemoryCacheService(),
      storageProvider: new InMemoryStorageProvider(new FakeClock()),
      aiProvider: new GroundedLocalAIProvider(),
      vectorStoreProvider: new InMemoryVectorStoreProvider(),
      paymentProvider: new StripePaymentProvider({ webhookSecret: STRIPE_SECRET }),
      cinemaProvider: new AuthorizedCinemaPartnerProvider({ webhookSecret: PARTNER_SECRET }),
    });
    app = createExpressApp(container, env, pino);
  });

  afterAll(async () => {
    if (createdEventIds.length > 0) {
      await prisma.billingWebhookEvent.deleteMany({
        where: { externalEventId: { in: createdEventIds } },
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.partnerBooking.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.entitlement.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.subscription.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.auditEvent.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    if (createdCinemaIds.length > 0) {
      await prisma.cinema.deleteMany({ where: { id: { in: createdCinemaIds } } });
    }
    await prisma.$disconnect();
  });

  it("persists subscriptions, materialized entitlements, idempotent webhook events, and partner bookings in PostgreSQL", async () => {
    const suffix = randomUUID().slice(0, 8);
    const signup = await request(app).post("/v1/auth/signup").send({
      email: `p8-user-${suffix}@cinebridge.test`,
      password: "Phase8Password2026!",
      username: `p8usr_${suffix}`,
      displayName: "Phase 8 User",
    });
    const userId = signup.body.user.id as string;
    const token = signup.body.session.accessToken as string;
    createdUserIds.push(userId);

    const nowSec = Math.floor(Date.now() / 1000);
    const stripeEventId = `evt_pg_${suffix}`;
    createdEventIds.push(stripeEventId);

    const stripeBody = JSON.stringify({
      id: stripeEventId,
      type: "checkout.session.completed",
      data: {
        object: {
          customer: `cus_pg_${suffix}`,
          subscription: `sub_pg_${suffix}`,
          status: "active",
          metadata: { userId, tier: "DEVELOPER" },
        },
      },
    });
    const stripeSig = signStripeWebhookPayload(stripeBody, STRIPE_SECRET, nowSec);

    const wh1 = await request(app)
      .post("/v1/billing/webhooks/stripe")
      .set("Content-Type", "application/json")
      .set("stripe-signature", stripeSig)
      .send(stripeBody)
      .expect(200);
    expect(wh1.body.duplicate).toBe(false);

    // Repeat webhook hits PostgreSQL unique constraint and deduplicates cleanly
    const wh2 = await request(app)
      .post("/v1/billing/webhooks/stripe")
      .set("Content-Type", "application/json")
      .set("stripe-signature", stripeSig)
      .send(stripeBody)
      .expect(200);
    expect(wh2.body.duplicate).toBe(true);

    const dbSub = await prisma.subscription.findUnique({ where: { userId } });
    expect(dbSub?.tier).toBe("DEVELOPER");
    const dbEnt = await prisma.entitlement.findUnique({
      where: { userId_key: { userId, key: "developer.api_access" } },
    });
    expect(dbEnt?.enabled).toBe(true);

    // Partner booking persisted -> confirmed via signed partner webhook
    const cinema = await request(app)
      .post("/v1/cinemas")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: `Amirani ${suffix}`, city: "Tbilisi", countryCode: "GE" })
      .expect(201);
    createdCinemaIds.push(cinema.body.id as string);

    const booking = await request(app)
      .post("/v1/partners/bookings")
      .set("Authorization", `Bearer ${token}`)
      .send({
        cinemaId: cinema.body.id,
        partnerShowtimeId: `st_${suffix}`,
        ticketCount: 2,
        currencyCode: "GEL",
      })
      .expect(201);
    expect(booking.body.status).toBe("REDIRECTED");

    const partnerEventId = `pevt_pg_${suffix}`;
    createdEventIds.push(partnerEventId);
    const partnerBody = JSON.stringify({
      eventId: partnerEventId,
      bookingId: booking.body.id,
      status: "CONFIRMED",
      partnerReference: `AMIRANI-${suffix}`,
    });
    const partnerSig = signPartnerWebhookPayload(partnerBody, PARTNER_SECRET, nowSec);

    await request(app)
      .post("/v1/partners/webhooks/cinebridge-partner-pilot")
      .set("Content-Type", "application/json")
      .set("x-partner-signature", partnerSig)
      .send(partnerBody)
      .expect(200);

    const dbBooking = await prisma.partnerBooking.findUnique({ where: { id: booking.body.id } });
    expect(dbBooking?.status).toBe("CONFIRMED");
    expect(dbBooking?.partnerReference).toBe(`AMIRANI-${suffix}`);
    expect(dbBooking?.partnerConfirmedAt).toBeTruthy();
  });
});
