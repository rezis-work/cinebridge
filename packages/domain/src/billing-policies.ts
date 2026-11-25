import { ConflictError, ForbiddenError } from "./errors.js";
import type {
  CommercialReadinessReport,
  EntitlementKey,
  PartnerBookingStatus,
  PlanDefinition,
  PlanTier,
} from "./billing.js";

export const PLAN_CATALOG: readonly PlanDefinition[] = [
  {
    tier: "FREE",
    name: "Free Consumer",
    monthlyPriceMinor: 0,
    currencyCode: "USD",
    tagline: "Core catalog discovery, personal library, private Cinema Diary & starter AI companion.",
    features: [
      "Unlimited watch history & manual collections",
      "Private-by-default Cinema Diary with EXIF stripping & ticket redaction",
      "Up to 3 Smart Collections",
      "15 AI Movie Companion requests/day",
      "100 MB private diary media storage",
    ],
    entitlements: {
      "ai.daily_requests": { enabled: true, limitValue: 15 },
      "collections.smart_max": { enabled: true, limitValue: 3 },
      "diary.media_quota_mb": { enabled: true, limitValue: 100 },
      "recaps.advanced": { enabled: false, limitValue: null },
      "developer.api_access": { enabled: false, limitValue: null },
    },
  },
  {
    tier: "PREMIUM",
    name: "CineBridge Plus",
    monthlyPriceMinor: 499,
    currencyCode: "USD",
    tagline: "Expanded AI companion, unlimited smart collections, advanced recaps & higher media quota.",
    features: [
      "150 AI Movie Companion requests/day",
      "Unlimited Smart & Challenge Collections",
      "2,000 MB private Cinema Diary photo/ticket archive",
      "Advanced annual film recaps & custom trivia",
    ],
    entitlements: {
      "ai.daily_requests": { enabled: true, limitValue: 150 },
      "collections.smart_max": { enabled: true, limitValue: 999 },
      "diary.media_quota_mb": { enabled: true, limitValue: 2000 },
      "recaps.advanced": { enabled: true, limitValue: null },
      "developer.api_access": { enabled: false, limitValue: null },
    },
  },
  {
    tier: "DEVELOPER",
    name: "Developer Platform",
    monthlyPriceMinor: 2900,
    currencyCode: "USD",
    tagline: "Redistributable catalog API keys, usage analytics, webhooks & generated SDKs.",
    features: [
      "All CineBridge Plus consumer features",
      "Licensed Developer API keys & scopes",
      "Outbound HMAC webhooks & usage metering",
      "TypeScript & Python generated SDKs",
    ],
    entitlements: {
      "ai.daily_requests": { enabled: true, limitValue: 300 },
      "collections.smart_max": { enabled: true, limitValue: 999 },
      "diary.media_quota_mb": { enabled: true, limitValue: 5000 },
      "recaps.advanced": { enabled: true, limitValue: null },
      "developer.api_access": { enabled: true, limitValue: 50000 },
    },
  },
  {
    tier: "BUSINESS",
    name: "Business & Cinema Partners",
    monthlyPriceMinor: null,
    currencyCode: "USD",
    tagline: "Custom SLAs, authorized cinema showtime/ticketing integration & enterprise quotas.",
    features: [
      "Authorized showtime & booking webhook integration",
      "Custom API rate limits & commercial redistribution agreements",
      "Dedicated support & SLA",
    ],
    entitlements: {
      "ai.daily_requests": { enabled: true, limitValue: 2000 },
      "collections.smart_max": { enabled: true, limitValue: 9999 },
      "diary.media_quota_mb": { enabled: true, limitValue: 25000 },
      "recaps.advanced": { enabled: true, limitValue: null },
      "developer.api_access": { enabled: true, limitValue: 500000 },
    },
  },
];

export function getPlanDefinition(tier: PlanTier): PlanDefinition {
  const found = PLAN_CATALOG.find((p) => p.tier === tier);
  return found ?? PLAN_CATALOG[0]!;
}

export function getEntitlementsForTier(
  tier: PlanTier,
): Array<{ key: EntitlementKey; enabled: boolean; limitValue: number | null }> {
  const plan = getPlanDefinition(tier);
  return (Object.keys(plan.entitlements) as EntitlementKey[]).map((key) => ({
    key,
    enabled: plan.entitlements[key].enabled,
    limitValue: plan.entitlements[key].limitValue,
  }));
}

/**
 * Commercial Rights Gate evaluator (Spec Pages 09 & 11):
 * Verifies whether all registered external catalog/discovery providers have commercial clearance
 * before monetized production launch.
 */
export function evaluateCommercialReadiness(
  commercialModeActive: boolean,
  providers: Array<{
    providerId: string;
    displayName: string;
    capability: string;
    licensePolicy: string;
    commercialAllowed: boolean;
  }>,
): CommercialReadinessReport {
  const evaluated = providers.map((p) => ({
    ...p,
    blockingCommercialLaunch: !p.commercialAllowed,
  }));
  const blockedProviderIds = evaluated
    .filter((p) => p.blockingCommercialLaunch)
    .map((p) => p.providerId);

  return {
    commercialModeActive,
    readyForCommercialLaunch: blockedProviderIds.length === 0,
    providers: evaluated,
    blockedProviderIds,
  };
}

/**
 * Strict Partner Booking State Machine (Spec Page 11):
 * Rule: NEVER display or transition a booking as CONFIRMED without verified partner confirmation.
 */
const ALLOWED_USER_TRANSITIONS: Record<PartnerBookingStatus, readonly PartnerBookingStatus[]> = {
  INITIATED: ["REDIRECTED", "PENDING_PARTNER", "CANCELED"],
  REDIRECTED: ["PENDING_PARTNER", "CANCELED"],
  PENDING_PARTNER: ["CANCELED"],
  CONFIRMED: [],
  FAILED: [],
  CANCELED: [],
  EXPIRED: [],
};

const ALLOWED_PARTNER_TRANSITIONS: Record<PartnerBookingStatus, readonly PartnerBookingStatus[]> = {
  INITIATED: ["PENDING_PARTNER", "CONFIRMED", "FAILED", "EXPIRED"],
  REDIRECTED: ["PENDING_PARTNER", "CONFIRMED", "FAILED", "EXPIRED"],
  PENDING_PARTNER: ["CONFIRMED", "FAILED", "EXPIRED"],
  CONFIRMED: ["CONFIRMED"], // idempotent repeat partner webhook
  FAILED: ["FAILED"],
  CANCELED: ["CANCELED"],
  EXPIRED: ["EXPIRED"],
};

export function assertPartnerBookingTransition(params: {
  currentStatus: PartnerBookingStatus;
  nextStatus: PartnerBookingStatus;
  actor: "USER" | "PARTNER_WEBHOOK";
  partnerReference?: string | null;
}): void {
  if (params.actor === "USER" && params.nextStatus === "CONFIRMED") {
    throw new ForbiddenError(
      "Bookings can never be marked CONFIRMED without an authenticated partner confirmation.",
      "PARTNER_CONFIRMATION_REQUIRED",
    );
  }

  if (params.nextStatus === "CONFIRMED" && !params.partnerReference) {
    throw new ConflictError(
      "Partner confirmation requires a verified partnerReference.",
      "MISSING_PARTNER_REFERENCE",
    );
  }

  const table =
    params.actor === "PARTNER_WEBHOOK" ? ALLOWED_PARTNER_TRANSITIONS : ALLOWED_USER_TRANSITIONS;
  const allowed = table[params.currentStatus] ?? [];
  if (!allowed.includes(params.nextStatus)) {
    throw new ConflictError(
      `Invalid partner booking transition from ${params.currentStatus} to ${params.nextStatus} by ${params.actor}`,
      "INVALID_BOOKING_TRANSITION",
    );
  }
}
