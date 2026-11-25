import { createHash, randomUUID } from "node:crypto";
import { inject, injectable, multiInject, optional } from "inversify";
import {
  assertAdminMfaPolicy,
  assertHasRole,
  assertPartnerBookingTransition,
  evaluateCommercialReadiness,
  ForbiddenError,
  getEntitlementsForTier,
  getPlanDefinition,
  NotFoundError,
  PLAN_CATALOG,
  UnauthorizedError,
  type AuthenticatedPrincipal,
  type CommercialReadinessReport,
  type EntitlementKey,
  type PartnerBooking,
  type PartnerBookingStatus,
  type PartnerShowtime,
  type PlanDefinition,
  type PlanTier,
  type UserEntitlement,
  type UserSubscription,
} from "@cinebridge/domain";
import { TYPES } from "../tokens.js";
import type {
  BillingRepository,
  CinemaProvider,
  PartnerBookingRepository,
  PaymentProvider,
} from "../ports/billing.js";
import type { CatalogRepository, CatalogRuntimeConfig } from "../ports/catalog.js";
import type { DiaryRepository } from "../ports/diary.js";
import type { AvailabilityProvider, TrailerProvider } from "../ports/providers.js";
import type { AuditEventRepository, UserRepository } from "../ports/repositories.js";
import type { AuthConfig, Clock } from "../ports/services.js";
import type { CatalogProviderRegistry } from "../services/catalog-provider-registry.js";

@injectable()
export class BillingUseCase {
  constructor(
    @inject(TYPES.BillingRepository) private readonly billingRepo: BillingRepository,
    @inject(TYPES.PaymentProvider) private readonly paymentProvider: PaymentProvider,
    @inject(TYPES.UserRepository) private readonly userRepo: UserRepository,
    @inject(TYPES.AuditEventRepository) private readonly auditEvents: AuditEventRepository,
    @inject(TYPES.Clock) private readonly clock: Clock,
  ) {}

  listPlans(): readonly PlanDefinition[] {
    return PLAN_CATALOG;
  }

  async getMyBilling(principal: AuthenticatedPrincipal): Promise<{
    subscription: UserSubscription;
    plan: PlanDefinition;
    entitlements: UserEntitlement[];
  }> {
    const now = this.clock.now();
    let sub = await this.billingRepo.getSubscriptionByUserId(principal.userId);
    if (!sub) {
      sub = await this.billingRepo.upsertSubscription(
        {
          userId: principal.userId,
          tier: "FREE",
          status: "ACTIVE",
          provider: "internal",
          externalCustomerId: null,
          externalSubscriptionId: null,
          currentPeriodStart: now,
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
        },
        now,
      );
      await this.billingRepo.replacePlanEntitlements(
        principal.userId,
        getEntitlementsForTier("FREE"),
        now,
      );
    }

    const entitlements = await this.billingRepo.listEntitlements(principal.userId);
    return {
      subscription: sub,
      plan: getPlanDefinition(sub.tier),
      entitlements,
    };
  }

  async checkEntitlement(
    userId: string,
    key: EntitlementKey,
  ): Promise<{ enabled: boolean; limitValue: number | null; tier: PlanTier }> {
    const sub = await this.billingRepo.getSubscriptionByUserId(userId);
    const tier: PlanTier = sub && sub.status !== "CANCELED" ? sub.tier : "FREE";
    const stored = await this.billingRepo.listEntitlements(userId);
    const match = stored.find((e) => e.key === key);
    if (match) {
      return { enabled: match.enabled, limitValue: match.limitValue, tier };
    }
    const planDef = getPlanDefinition(tier);
    return {
      enabled: planDef.entitlements[key].enabled,
      limitValue: planDef.entitlements[key].limitValue,
      tier,
    };
  }

  async createCheckoutSession(
    principal: AuthenticatedPrincipal,
    input: { tier: "PREMIUM" | "DEVELOPER"; successUrl?: string; cancelUrl?: string },
    requestId: string | null,
  ): Promise<{ sessionId: string; checkoutUrl: string; tier: PlanTier }> {
    const account = await this.userRepo.findAccountById(principal.userId);
    if (!account) throw new NotFoundError("User", principal.userId);

    const session = await this.paymentProvider.createCheckoutSession({
      userId: principal.userId,
      email: account.user.email,
      tier: input.tier,
      successUrl: input.successUrl ?? "http://localhost:3000/billing?checkout=success",
      cancelUrl: input.cancelUrl ?? "http://localhost:3000/billing?checkout=canceled",
    });

    await this.auditEvents.record({
      actorUserId: principal.userId,
      action: "billing.checkout_initiated",
      targetType: "Subscription",
      targetId: session.sessionId,
      requestId,
      metadata: { tier: input.tier, provider: this.paymentProvider.providerId },
    });

    return { ...session, tier: input.tier };
  }

  async createBillingPortal(
    principal: AuthenticatedPrincipal,
    returnUrl = "http://localhost:3000/billing",
  ): Promise<{ portalUrl: string }> {
    const sub = await this.billingRepo.getSubscriptionByUserId(principal.userId);
    if (!sub?.externalCustomerId) {
      throw new NotFoundError("BillingCustomer", principal.userId);
    }
    return this.paymentProvider.createBillingPortalSession({
      externalCustomerId: sub.externalCustomerId,
      returnUrl,
    });
  }

  async processStripeWebhook(
    rawBody: string,
    signatureHeader: string | undefined,
    requestId: string | null,
  ): Promise<{ received: true; duplicate: boolean; eventId: string; eventType: string }> {
    const now = this.clock.now();
    const verified = this.paymentProvider.verifyAndParseWebhook({
      rawBody,
      signatureHeader,
      now,
    });

    const payloadHash = createHash("sha256").update(rawBody).digest("hex");
    const isNew = await this.billingRepo.recordWebhookEventIfNew(
      {
        provider: this.paymentProvider.providerId,
        externalEventId: verified.eventId,
        eventType: verified.eventType,
        payloadHash,
      },
      now,
    );

    if (!isNew) {
      return {
        received: true,
        duplicate: true,
        eventId: verified.eventId,
        eventType: verified.eventType,
      };
    }

    if (verified.userId) {
      if (
        verified.eventType === "checkout.session.completed" ||
        verified.eventType === "customer.subscription.updated"
      ) {
        const nextTier: PlanTier = verified.tier ?? "PREMIUM";
        const nextStatus = verified.status ?? "ACTIVE";
        await this.billingRepo.upsertSubscription(
          {
            userId: verified.userId,
            tier: nextStatus === "CANCELED" ? "FREE" : nextTier,
            status: nextStatus,
            provider: this.paymentProvider.providerId,
            externalCustomerId: verified.externalCustomerId,
            externalSubscriptionId: verified.externalSubscriptionId,
            currentPeriodStart: now,
            currentPeriodEnd: verified.currentPeriodEnd,
            cancelAtPeriodEnd: verified.cancelAtPeriodEnd,
          },
          now,
        );
        const effectiveTier: PlanTier = nextStatus === "CANCELED" ? "FREE" : nextTier;
        await this.billingRepo.replacePlanEntitlements(
          verified.userId,
          getEntitlementsForTier(effectiveTier),
          now,
        );
      } else if (verified.eventType === "customer.subscription.deleted") {
        await this.billingRepo.upsertSubscription(
          {
            userId: verified.userId,
            tier: "FREE",
            status: "CANCELED",
            provider: this.paymentProvider.providerId,
            externalCustomerId: verified.externalCustomerId,
            externalSubscriptionId: verified.externalSubscriptionId,
            currentPeriodStart: now,
            currentPeriodEnd: now,
            cancelAtPeriodEnd: true,
          },
          now,
        );
        await this.billingRepo.replacePlanEntitlements(
          verified.userId,
          getEntitlementsForTier("FREE"),
          now,
        );
      } else if (verified.eventType === "invoice.payment_failed") {
        const current = await this.billingRepo.getSubscriptionByUserId(verified.userId);
        if (current) {
          await this.billingRepo.upsertSubscription(
            {
              userId: verified.userId,
              tier: current.tier,
              status: "PAST_DUE",
              provider: this.paymentProvider.providerId,
              externalCustomerId: current.externalCustomerId,
              externalSubscriptionId: current.externalSubscriptionId,
              currentPeriodStart: current.currentPeriodStart,
              currentPeriodEnd: current.currentPeriodEnd,
              cancelAtPeriodEnd: current.cancelAtPeriodEnd,
            },
            now,
          );
        }
      }

      await this.auditEvents.record({
        actorUserId: verified.userId,
        action: `billing.webhook.${verified.eventType}`,
        targetType: "Subscription",
        targetId: verified.externalSubscriptionId ?? verified.eventId,
        requestId,
        metadata: { eventId: verified.eventId, tier: verified.tier, status: verified.status },
      });
    }

    return {
      received: true,
      duplicate: false,
      eventId: verified.eventId,
      eventType: verified.eventType,
    };
  }
}

@injectable()
export class CinemaPartnerUseCase {
  constructor(
    @inject(TYPES.PartnerBookingRepository)
    private readonly bookingRepo: PartnerBookingRepository,
    @inject(TYPES.BillingRepository) private readonly billingRepo: BillingRepository,
    @inject(TYPES.CinemaProvider) private readonly cinemaProvider: CinemaProvider,
    @inject(TYPES.DiaryRepository) private readonly diaryRepo: DiaryRepository,
    @inject(TYPES.CatalogRepository) private readonly catalogRepo: CatalogRepository,
    @inject(TYPES.AuditEventRepository) private readonly auditEvents: AuditEventRepository,
    @inject(TYPES.Clock) private readonly clock: Clock,
  ) {}

  async listAuthorizedShowtimes(
    cinemaId: string,
    dateIso?: string,
  ): Promise<{ cinemaId: string; date: string; provider: string; showtimes: PartnerShowtime[] }> {
    const cinema = await this.diaryRepo.findCinemaById(cinemaId);
    if (!cinema) throw new NotFoundError("Cinema", cinemaId);

    const effectiveDate = dateIso ?? this.clock.now().toISOString().slice(0, 10);
    const catalogSample = await this.catalogRepo.searchTitles({ type: "MOVIE", limit: 5 });

    const showtimes = await this.cinemaProvider.getAuthorizedShowtimes({
      cinemaId: cinema.id,
      cinemaName: cinema.name,
      city: cinema.city,
      countryCode: cinema.countryCode,
      dateIso: effectiveDate,
      sampleTitles: catalogSample.items.map((t) => ({
        id: t.id,
        canonicalTitle: t.canonicalTitle,
      })),
    });

    return {
      cinemaId: cinema.id,
      date: effectiveDate,
      provider: this.cinemaProvider.providerId,
      showtimes,
    };
  }

  /**
   * Initiates an authorized partner booking referral.
   * Strictly sets status = REDIRECTED (NEVER CONFIRMED before partner webhook verification).
   */
  async initiateBooking(
    principal: AuthenticatedPrincipal,
    input: {
      cinemaId: string;
      titleId?: string | null;
      partnerProvider: string;
      partnerShowtimeId: string;
      ticketCount: number;
      seatSummary?: string | null;
      totalPriceMinor?: number | null;
      currencyCode: string;
    },
    requestId: string | null,
  ): Promise<PartnerBooking> {
    const cinema = await this.diaryRepo.findCinemaById(input.cinemaId);
    if (!cinema) throw new NotFoundError("Cinema", input.cinemaId);

    if (input.titleId) {
      const title = await this.catalogRepo.getTitleDetailById(input.titleId);
      if (!title || title.isTombstoned) throw new NotFoundError("Title", input.titleId);
    }

    const bookingId = randomUUID();
    const referralUrl = this.cinemaProvider.buildReferralUrl({
      cinemaId: cinema.id,
      partnerShowtimeId: input.partnerShowtimeId,
      bookingId,
    });

    const booking = await this.bookingRepo.createBooking(
      {
        id: bookingId,
        userId: principal.userId,
        cinemaId: cinema.id,
        titleId: input.titleId ?? null,
        partnerProvider: input.partnerProvider,
        partnerShowtimeId: input.partnerShowtimeId,
        referralUrl,
        seatSummary: input.seatSummary ?? null,
        ticketCount: input.ticketCount,
        totalPriceMinor: input.totalPriceMinor ?? null,
        currencyCode: input.currencyCode.toUpperCase(),
        status: "REDIRECTED",
      },
      this.clock.now(),
    );

    await this.auditEvents.record({
      actorUserId: principal.userId,
      action: "partner.booking_initiated",
      targetType: "PartnerBooking",
      targetId: booking.id,
      requestId,
      metadata: {
        cinemaId: cinema.id,
        partnerProvider: input.partnerProvider,
        partnerShowtimeId: input.partnerShowtimeId,
      },
    });

    return booking;
  }

  async listMyBookings(principal: AuthenticatedPrincipal, limit = 30): Promise<PartnerBooking[]> {
    return this.bookingRepo.listBookingsForUser(principal.userId, limit);
  }

  async cancelBooking(
    principal: AuthenticatedPrincipal,
    bookingId: string,
    requestId: string | null,
  ): Promise<PartnerBooking> {
    const booking = await this.bookingRepo.findBookingById(bookingId);
    if (!booking || booking.userId !== principal.userId) {
      throw new NotFoundError("PartnerBooking", bookingId);
    }

    assertPartnerBookingTransition({
      currentStatus: booking.status,
      nextStatus: "CANCELED",
      actor: "USER",
    });

    const updated = await this.bookingRepo.updateBookingStatus(
      booking.id,
      { status: "CANCELED" },
      this.clock.now(),
    );

    await this.auditEvents.record({
      actorUserId: principal.userId,
      action: "partner.booking_canceled",
      targetType: "PartnerBooking",
      targetId: booking.id,
      requestId,
    });

    return updated;
  }

  /**
   * Authenticated partner booking confirmation webhook.
   * This is the ONLY path permitted to transition a PartnerBooking to CONFIRMED.
   */
  async processPartnerWebhook(params: {
    provider: string;
    rawBody: string;
    signatureHeader: string | undefined;
    payload: {
      eventId: string;
      bookingId: string;
      status: PartnerBookingStatus;
      partnerReference?: string | null;
      seatSummary?: string | null;
      confirmedAt?: string | null;
    };
    requestId: string | null;
  }): Promise<{ received: true; duplicate: boolean; booking: PartnerBooking }> {
    const now = this.clock.now();
    const valid = this.cinemaProvider.verifyWebhookSignature({
      rawBody: params.rawBody,
      signatureHeader: params.signatureHeader,
      now,
    });
    if (!valid) {
      throw new UnauthorizedError("Invalid cinema partner webhook signature", "INVALID_WEBHOOK_SIGNATURE");
    }

    const booking = await this.bookingRepo.findBookingById(params.payload.bookingId);
    if (!booking) throw new NotFoundError("PartnerBooking", params.payload.bookingId);

    const payloadHash = createHash("sha256").update(params.rawBody).digest("hex");
    const isNew = await this.billingRepo.recordWebhookEventIfNew(
      {
        provider: `partner:${params.provider}`,
        externalEventId: params.payload.eventId,
        eventType: `booking.${params.payload.status.toLowerCase()}`,
        payloadHash,
      },
      now,
    );

    if (!isNew) {
      return { received: true, duplicate: true, booking };
    }

    assertPartnerBookingTransition({
      currentStatus: booking.status,
      nextStatus: params.payload.status,
      actor: "PARTNER_WEBHOOK",
      partnerReference: params.payload.partnerReference ?? booking.partnerReference,
    });

    const updated = await this.bookingRepo.updateBookingStatus(
      booking.id,
      {
        status: params.payload.status,
        partnerReference: params.payload.partnerReference ?? booking.partnerReference,
        seatSummary: params.payload.seatSummary ?? booking.seatSummary,
        partnerConfirmedAt:
          params.payload.status === "CONFIRMED"
            ? params.payload.confirmedAt
              ? new Date(params.payload.confirmedAt)
              : now
            : booking.partnerConfirmedAt,
      },
      now,
    );

    await this.auditEvents.record({
      actorUserId: booking.userId,
      action: `partner.booking_${params.payload.status.toLowerCase()}`,
      targetType: "PartnerBooking",
      targetId: booking.id,
      requestId: params.requestId,
      metadata: {
        provider: params.provider,
        partnerReference: updated.partnerReference,
      },
    });

    return { received: true, duplicate: false, booking: updated };
  }
}

@injectable()
export class CommercialReadinessUseCase {
  constructor(
    @inject(TYPES.CatalogProviderRegistry)
    private readonly registry: CatalogProviderRegistry,
    @multiInject(TYPES.AvailabilityProvider)
    @optional()
    private readonly availabilityProviders: AvailabilityProvider[] = [],
    @multiInject(TYPES.TrailerProvider)
    @optional()
    private readonly trailerProviders: TrailerProvider[] = [],
    @inject(TYPES.CatalogRuntimeConfig)
    private readonly catalogConfig: CatalogRuntimeConfig,
    @inject(TYPES.AuthConfig) private readonly authConfig: AuthConfig,
  ) {}

  async getReadinessReport(principal: AuthenticatedPrincipal): Promise<CommercialReadinessReport> {
    assertHasRole(principal, ["ADMIN"]);
    assertAdminMfaPolicy(principal, this.authConfig.requireAdminMfa);

    const catalogSnapshots = this.registry.getAllHealthSnapshots().map((h) => ({
      providerId: h.providerId,
      displayName: h.displayName,
      capability: h.capability,
      licensePolicy: h.licensePolicy,
      commercialAllowed: h.commercialAllowed,
    }));

    const extraProviders = [
      ...this.availabilityProviders.map((p) => ({
        providerId: p.providerId,
        displayName: p.displayName,
        capability: "availability",
        licensePolicy: p.licensePolicy,
        commercialAllowed: p.commercialAllowed,
      })),
      ...this.trailerProviders.map((p) => ({
        providerId: p.providerId,
        displayName: p.displayName,
        capability: "trailer",
        licensePolicy: p.licensePolicy,
        commercialAllowed: p.commercialAllowed,
      })),
    ];

    return evaluateCommercialReadiness(this.catalogConfig.commercialMode, [
      ...catalogSnapshots,
      ...extraProviders,
    ]);
  }

  assertCommercialClearedForAction(): void {
    const snapshots = this.registry.getAllHealthSnapshots();
    const blocked = snapshots.filter((s) => !s.commercialAllowed);
    if (this.catalogConfig.commercialMode && blocked.length > 0) {
      throw new ForbiddenError(
        `Commercial mode blocked: provider(s) lack commercial license (${blocked.map((b) => b.providerId).join(", ")})`,
        "COMMERCIAL_RIGHTS_BLOCKED",
      );
    }
  }
}
