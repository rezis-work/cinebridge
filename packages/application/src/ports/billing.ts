import type {
  EntitlementKey,
  PartnerBooking,
  PartnerBookingStatus,
  PartnerShowtime,
  PlanTier,
  SubscriptionStatus,
  UserEntitlement,
  UserSubscription,
} from "@cinebridge/domain";

export interface VerifiedStripeWebhookEvent {
  eventId: string;
  eventType:
    | "checkout.session.completed"
    | "customer.subscription.updated"
    | "customer.subscription.deleted"
    | "invoice.payment_failed"
    | "unknown";
  userId: string | null;
  tier: PlanTier | null;
  status: SubscriptionStatus | null;
  externalCustomerId: string | null;
  externalSubscriptionId: string | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
}

export interface PaymentProvider {
  readonly providerId: string;
  createCheckoutSession(params: {
    userId: string;
    email: string;
    tier: "PREMIUM" | "DEVELOPER";
    successUrl: string;
    cancelUrl: string;
  }): Promise<{ sessionId: string; checkoutUrl: string }>;
  createBillingPortalSession(params: {
    externalCustomerId: string;
    returnUrl: string;
  }): Promise<{ portalUrl: string }>;
  verifyAndParseWebhook(params: {
    rawBody: string;
    signatureHeader: string | undefined;
    now: Date;
  }): VerifiedStripeWebhookEvent;
}

export interface CinemaProvider {
  readonly providerId: string;
  readonly displayName: string;
  getAuthorizedShowtimes(params: {
    cinemaId: string;
    cinemaName: string;
    city: string;
    countryCode: string;
    dateIso: string;
    sampleTitles: Array<{ id: string; canonicalTitle: string }>;
  }): Promise<PartnerShowtime[]>;
  buildReferralUrl(params: {
    cinemaId: string;
    partnerShowtimeId: string;
    bookingId: string;
  }): string;
  verifyWebhookSignature(params: {
    rawBody: string;
    signatureHeader: string | undefined;
    now: Date;
  }): boolean;
}

export interface BillingRepository {
  getSubscriptionByUserId(userId: string): Promise<UserSubscription | null>;
  upsertSubscription(
    input: {
      userId: string;
      tier: PlanTier;
      status: SubscriptionStatus;
      provider: string;
      externalCustomerId: string | null;
      externalSubscriptionId: string | null;
      currentPeriodStart: Date;
      currentPeriodEnd: Date | null;
      cancelAtPeriodEnd: boolean;
    },
    now: Date,
  ): Promise<UserSubscription>;
  listEntitlements(userId: string): Promise<UserEntitlement[]>;
  replacePlanEntitlements(
    userId: string,
    entitlements: Array<{ key: EntitlementKey; enabled: boolean; limitValue: number | null }>,
    now: Date,
  ): Promise<UserEntitlement[]>;
  /**
   * Returns true if this webhook eventId is NEW and was recorded;
   * returns false if it was already processed (idempotent replay guard).
   */
  recordWebhookEventIfNew(
    input: {
      provider: string;
      externalEventId: string;
      eventType: string;
      payloadHash: string;
    },
    now: Date,
  ): Promise<boolean>;
}

export interface PartnerBookingRepository {
  createBooking(
    input: {
      id: string;
      userId: string;
      cinemaId: string;
      titleId: string | null;
      partnerProvider: string;
      partnerShowtimeId: string;
      referralUrl: string;
      seatSummary: string | null;
      ticketCount: number;
      totalPriceMinor: number | null;
      currencyCode: string;
      status: PartnerBookingStatus;
    },
    now: Date,
  ): Promise<PartnerBooking>;
  findBookingById(bookingId: string): Promise<PartnerBooking | null>;
  listBookingsForUser(userId: string, limit: number): Promise<PartnerBooking[]>;
  updateBookingStatus(
    bookingId: string,
    patch: {
      status: PartnerBookingStatus;
      partnerReference?: string | null;
      seatSummary?: string | null;
      partnerConfirmedAt?: Date | null;
      linkedVisitId?: string | null;
    },
    now: Date,
  ): Promise<PartnerBooking>;
}
