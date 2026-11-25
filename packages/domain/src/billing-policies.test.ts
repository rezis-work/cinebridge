import { describe, expect, it } from "vitest";
import {
  assertPartnerBookingTransition,
  evaluateCommercialReadiness,
  getEntitlementsForTier,
} from "./billing-policies.js";

describe("Phase 8 Billing, Commercial Rights Gate & Partner Booking Policies", () => {
  it("flags unlicensed providers as blocking commercial launch until commercialAllowed=true", () => {
    const blocked = evaluateCommercialReadiness(false, [
      {
        providerId: "tmdb",
        displayName: "TMDB",
        capability: "movie",
        licensePolicy: "NON_COMMERCIAL_ONLY",
        commercialAllowed: false,
      },
      {
        providerId: "youtube",
        displayName: "YouTube",
        capability: "trailer",
        licensePolicy: "DISPLAY_ONLY_EMBED",
        commercialAllowed: true,
      },
    ]);
    expect(blocked.readyForCommercialLaunch).toBe(false);
    expect(blocked.blockedProviderIds).toEqual(["tmdb"]);

    const cleared = evaluateCommercialReadiness(true, [
      {
        providerId: "tmdb",
        displayName: "TMDB",
        capability: "movie",
        licensePolicy: "COMMERCIAL_LICENSED",
        commercialAllowed: true,
      },
    ]);
    expect(cleared.readyForCommercialLaunch).toBe(true);
    expect(cleared.blockedProviderIds).toEqual([]);
  });

  it("maps tier entitlements cleanly across FREE, PREMIUM, and DEVELOPER plans", () => {
    const free = getEntitlementsForTier("FREE");
    const premium = getEntitlementsForTier("PREMIUM");
    const dev = getEntitlementsForTier("DEVELOPER");

    expect(free.find((e) => e.key === "ai.daily_requests")?.limitValue).toBe(15);
    expect(free.find((e) => e.key === "developer.api_access")?.enabled).toBe(false);
    expect(premium.find((e) => e.key === "ai.daily_requests")?.limitValue).toBe(150);
    expect(premium.find((e) => e.key === "recaps.advanced")?.enabled).toBe(true);
    expect(dev.find((e) => e.key === "developer.api_access")?.enabled).toBe(true);
  });

  it("strictly forbids marking PartnerBooking as CONFIRMED without an authenticated partner webhook & reference", () => {
    expect(() =>
      assertPartnerBookingTransition({
        currentStatus: "REDIRECTED",
        nextStatus: "CONFIRMED",
        actor: "USER",
        partnerReference: "FAKE-REF",
      }),
    ).toThrow(/PARTNER_CONFIRMATION_REQUIRED|authenticated partner confirmation/i);

    expect(() =>
      assertPartnerBookingTransition({
        currentStatus: "REDIRECTED",
        nextStatus: "CONFIRMED",
        actor: "PARTNER_WEBHOOK",
        partnerReference: null,
      }),
    ).toThrow(/partnerReference/i);

    // Valid partner webhook confirmation succeeds (and repeat webhook is idempotent)
    expect(() =>
      assertPartnerBookingTransition({
        currentStatus: "REDIRECTED",
        nextStatus: "CONFIRMED",
        actor: "PARTNER_WEBHOOK",
        partnerReference: "CAVEA-CONF-9921",
      }),
    ).not.toThrow();

    expect(() =>
      assertPartnerBookingTransition({
        currentStatus: "CONFIRMED",
        nextStatus: "CONFIRMED",
        actor: "PARTNER_WEBHOOK",
        partnerReference: "CAVEA-CONF-9921",
      }),
    ).not.toThrow();

    // User cannot cancel an already confirmed booking
    expect(() =>
      assertPartnerBookingTransition({
        currentStatus: "CONFIRMED",
        nextStatus: "CANCELED",
        actor: "USER",
      }),
    ).toThrow(/Invalid partner booking transition/i);
  });
});
