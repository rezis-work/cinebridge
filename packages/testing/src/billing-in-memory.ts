import { randomUUID } from "node:crypto";
import { injectable } from "inversify";
import type {
  BillingRepository,
  PartnerBookingRepository,
} from "@cinebridge/application";
import type {
  EntitlementKey,
  PartnerBooking,
  PartnerBookingStatus,
  PlanTier,
  SubscriptionStatus,
  UserEntitlement,
  UserSubscription,
} from "@cinebridge/domain";

@injectable()
export class InMemoryBillingRepository implements BillingRepository {
  public readonly subscriptions = new Map<string, UserSubscription>();
  public readonly entitlements = new Map<string, Map<EntitlementKey, UserEntitlement>>();
  public readonly processedWebhooks = new Set<string>();

  async getSubscriptionByUserId(userId: string): Promise<UserSubscription | null> {
    return this.subscriptions.get(userId) ?? null;
  }

  async upsertSubscription(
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
  ): Promise<UserSubscription> {
    const existing = this.subscriptions.get(input.userId);
    const sub: UserSubscription = {
      id: existing?.id ?? randomUUID(),
      ...input,
      updatedAt: now,
    };
    this.subscriptions.set(input.userId, sub);
    return sub;
  }

  async listEntitlements(userId: string): Promise<UserEntitlement[]> {
    const map = this.entitlements.get(userId);
    return map ? [...map.values()] : [];
  }

  async replacePlanEntitlements(
    userId: string,
    entitlements: Array<{ key: EntitlementKey; enabled: boolean; limitValue: number | null }>,
    now: Date,
  ): Promise<UserEntitlement[]> {
    let map = this.entitlements.get(userId);
    if (!map) {
      map = new Map();
      this.entitlements.set(userId, map);
    }
    const out: UserEntitlement[] = [];
    for (const item of entitlements) {
      const existing = map.get(item.key);
      const rec: UserEntitlement = {
        id: existing?.id ?? randomUUID(),
        userId,
        key: item.key,
        enabled: item.enabled,
        limitValue: item.limitValue,
        source: "PLAN",
        expiresAt: null,
        updatedAt: now,
      };
      map.set(item.key, rec);
      out.push(rec);
    }
    return out;
  }

  async recordWebhookEventIfNew(input: {
    provider: string;
    externalEventId: string;
    eventType: string;
    payloadHash: string;
  }): Promise<boolean> {
    const key = `${input.provider}:${input.externalEventId}`;
    if (this.processedWebhooks.has(key)) return false;
    this.processedWebhooks.add(key);
    return true;
  }
}

@injectable()
export class InMemoryPartnerBookingRepository implements PartnerBookingRepository {
  public readonly bookings = new Map<string, PartnerBooking>();

  async createBooking(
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
  ): Promise<PartnerBooking> {
    const rec: PartnerBooking = {
      ...input,
      partnerReference: null,
      partnerConfirmedAt: null,
      linkedVisitId: null,
      createdAt: now,
      updatedAt: now,
    };
    this.bookings.set(rec.id, rec);
    return rec;
  }

  async findBookingById(bookingId: string): Promise<PartnerBooking | null> {
    return this.bookings.get(bookingId) ?? null;
  }

  async listBookingsForUser(userId: string, limit: number): Promise<PartnerBooking[]> {
    return [...this.bookings.values()]
      .filter((b) => b.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit);
  }

  async updateBookingStatus(
    bookingId: string,
    patch: {
      status: PartnerBookingStatus;
      partnerReference?: string | null;
      seatSummary?: string | null;
      partnerConfirmedAt?: Date | null;
      linkedVisitId?: string | null;
    },
    now: Date,
  ): Promise<PartnerBooking> {
    const rec = this.bookings.get(bookingId);
    if (!rec) throw new Error("Booking not found");
    const updated: PartnerBooking = {
      ...rec,
      status: patch.status,
      partnerReference:
        patch.partnerReference !== undefined ? patch.partnerReference : rec.partnerReference,
      seatSummary: patch.seatSummary !== undefined ? patch.seatSummary : rec.seatSummary,
      partnerConfirmedAt:
        patch.partnerConfirmedAt !== undefined ? patch.partnerConfirmedAt : rec.partnerConfirmedAt,
      linkedVisitId: patch.linkedVisitId !== undefined ? patch.linkedVisitId : rec.linkedVisitId,
      updatedAt: now,
    };
    this.bookings.set(bookingId, updated);
    return updated;
  }
}
