import { describe, expect, it } from "vitest";
import {
  signStripeWebhookPayload,
  StripePaymentProvider,
} from "./billing/stripe.provider.js";
import {
  AuthorizedCinemaPartnerProvider,
  signPartnerWebhookPayload,
} from "./partners/cinema-partner.provider.js";

describe("Phase 8 Integrations: Stripe & Cinema Partner Webhook Verification", () => {
  it("verifies valid Stripe HMAC-SHA256 webhooks and rejects tampered or stale signatures", () => {
    const secret = "whsec_test_stripe_secret_key_12345";
    const provider = new StripePaymentProvider({ webhookSecret: secret, toleranceSeconds: 300 });
    const now = new Date("2026-11-25T12:00:00.000Z");
    const nowSec = Math.floor(now.getTime() / 1000);

    const payload = JSON.stringify({
      id: "evt_12345",
      type: "checkout.session.completed",
      data: {
        object: {
          customer: "cus_abc",
          subscription: "sub_xyz",
          metadata: { userId: "user-1", tier: "PREMIUM" },
        },
      },
    });

    const validSig = signStripeWebhookPayload(payload, secret, nowSec);
    const verified = provider.verifyAndParseWebhook({
      rawBody: payload,
      signatureHeader: validSig,
      now,
    });
    expect(verified.eventId).toBe("evt_12345");
    expect(verified.tier).toBe("PREMIUM");
    expect(verified.userId).toBe("user-1");

    // Tampered body fails
    expect(() =>
      provider.verifyAndParseWebhook({
        rawBody: payload.replace("PREMIUM", "DEVELOPER"),
        signatureHeader: validSig,
        now,
      }),
    ).toThrow(/Invalid Stripe webhook signature/i);

    // Expired timestamp fails
    const staleSig = signStripeWebhookPayload(payload, secret, nowSec - 600);
    expect(() =>
      provider.verifyAndParseWebhook({
        rawBody: payload,
        signatureHeader: staleSig,
        now,
      }),
    ).toThrow(/outside tolerance/i);
  });

  it("verifies cinema partner HMAC webhooks and builds authorized showtime referrals", async () => {
    const secret = "whsec_partner_secret_12345";
    const partner = new AuthorizedCinemaPartnerProvider({ webhookSecret: secret });
    const now = new Date("2026-11-25T12:00:00.000Z");
    const nowSec = Math.floor(now.getTime() / 1000);

    const showtimes = await partner.getAuthorizedShowtimes({
      cinemaId: "11111111-1111-4111-8111-111111111111",
      cinemaName: "Cavea Galleria",
      city: "Tbilisi",
      countryCode: "GE",
      dateIso: "2026-11-25",
      sampleTitles: [{ id: "t-1", canonicalTitle: "Interstellar" }],
    });
    expect(showtimes).toHaveLength(1);
    expect(showtimes[0]?.currencyCode).toBe("GEL");
    expect(showtimes[0]?.referralUrl).toContain("ref=cinebridge");

    const body = JSON.stringify({ eventId: "pevt_1", status: "CONFIRMED" });
    const sig = signPartnerWebhookPayload(body, secret, nowSec);
    expect(partner.verifyWebhookSignature({ rawBody: body, signatureHeader: sig, now })).toBe(true);
    expect(
      partner.verifyWebhookSignature({ rawBody: body + "x", signatureHeader: sig, now }),
    ).toBe(false);
  });
});
