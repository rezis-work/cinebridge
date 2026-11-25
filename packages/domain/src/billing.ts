export type PlanTier = "FREE" | "PREMIUM" | "DEVELOPER" | "BUSINESS";

export type SubscriptionStatus =
  | "ACTIVE"
  | "TRIALING"
  | "PAST_DUE"
  | "CANCELED"
  | "INCOMPLETE";

export type EntitlementKey =
  | "ai.daily_requests"
  | "collections.smart_max"
  | "diary.media_quota_mb"
  | "recaps.advanced"
  | "developer.api_access";

export type PartnerBookingStatus =
  | "INITIATED"
  | "REDIRECTED"
  | "PENDING_PARTNER"
  | "CONFIRMED"
  | "FAILED"
  | "CANCELED"
  | "EXPIRED";

export interface PlanDefinition {
  tier: PlanTier;
  name: string;
  monthlyPriceMinor: number | null; // null = custom pricing
  currencyCode: string;
  tagline: string;
  features: string[];
  entitlements: Record<EntitlementKey, { enabled: boolean; limitValue: number | null }>;
}

export interface UserSubscription {
  id: string;
  userId: string;
  tier: PlanTier;
  status: SubscriptionStatus;
  provider: string;
  externalCustomerId: string | null;
  externalSubscriptionId: string | null;
  currentPeriodStart: Date;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  updatedAt: Date;
}

export interface UserEntitlement {
  id: string;
  userId: string;
  key: EntitlementKey;
  enabled: boolean;
  limitValue: number | null;
  source: "PLAN" | "OVERRIDE";
  expiresAt: Date | null;
  updatedAt: Date;
}

export interface PartnerShowtime {
  showtimeId: string;
  partnerProvider: string;
  cinemaId: string;
  titleId: string | null;
  titleName: string;
  startsAt: string;
  format: string;
  auditorium: string | null;
  priceMinor: number | null;
  currencyCode: string;
  referralUrl: string;
  seatsAvailable: number | null;
}

export interface PartnerBooking {
  id: string;
  userId: string;
  cinemaId: string;
  titleId: string | null;
  partnerProvider: string;
  partnerShowtimeId: string;
  partnerReference: string | null;
  referralUrl: string;
  seatSummary: string | null;
  ticketCount: number;
  totalPriceMinor: number | null;
  currencyCode: string;
  status: PartnerBookingStatus;
  partnerConfirmedAt: Date | null;
  linkedVisitId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CommercialReadinessReport {
  commercialModeActive: boolean;
  readyForCommercialLaunch: boolean;
  providers: Array<{
    providerId: string;
    displayName: string;
    capability: string;
    licensePolicy: string;
    commercialAllowed: boolean;
    blockingCommercialLaunch: boolean;
  }>;
  blockedProviderIds: string[];
}
