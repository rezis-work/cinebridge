import { inject, injectable } from "inversify";
import { Prisma, type PrismaClient } from "@prisma/client";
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
import { DB_TYPES } from "../client.js";

@injectable()
export class PrismaBillingRepository implements BillingRepository {
  constructor(@inject(DB_TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  async getSubscriptionByUserId(userId: string): Promise<UserSubscription | null> {
    return this.prisma.subscription.findUnique({ where: { userId } });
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
    return this.prisma.subscription.upsert({
      where: { userId: input.userId },
      create: { ...input, updatedAt: now },
      update: {
        tier: input.tier,
        status: input.status,
        provider: input.provider,
        externalCustomerId: input.externalCustomerId,
        externalSubscriptionId: input.externalSubscriptionId,
        currentPeriodStart: input.currentPeriodStart,
        currentPeriodEnd: input.currentPeriodEnd,
        cancelAtPeriodEnd: input.cancelAtPeriodEnd,
        updatedAt: now,
      },
    });
  }

  async listEntitlements(userId: string): Promise<UserEntitlement[]> {
    const rows = await this.prisma.entitlement.findMany({ where: { userId } });
    return rows.map((r) => ({
      ...r,
      key: r.key as EntitlementKey,
    }));
  }

  async replacePlanEntitlements(
    userId: string,
    entitlements: Array<{ key: EntitlementKey; enabled: boolean; limitValue: number | null }>,
    now: Date,
  ): Promise<UserEntitlement[]> {
    const results: UserEntitlement[] = [];
    for (const item of entitlements) {
      const row = await this.prisma.entitlement.upsert({
        where: { userId_key: { userId, key: item.key } },
        create: {
          userId,
          key: item.key,
          enabled: item.enabled,
          limitValue: item.limitValue,
          source: "PLAN",
          updatedAt: now,
        },
        update: {
          enabled: item.enabled,
          limitValue: item.limitValue,
          source: "PLAN",
          updatedAt: now,
        },
      });
      results.push({ ...row, key: row.key as EntitlementKey });
    }
    return results;
  }

  async recordWebhookEventIfNew(
    input: {
      provider: string;
      externalEventId: string;
      eventType: string;
      payloadHash: string;
    },
    now: Date,
  ): Promise<boolean> {
    try {
      await this.prisma.billingWebhookEvent.create({
        data: {
          provider: input.provider,
          externalEventId: input.externalEventId,
          eventType: input.eventType,
          payloadHash: input.payloadHash,
          processedAt: now,
        },
      });
      return true;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        return false;
      }
      throw err;
    }
  }
}

@injectable()
export class PrismaPartnerBookingRepository implements PartnerBookingRepository {
  constructor(@inject(DB_TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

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
    return this.prisma.partnerBooking.create({
      data: {
        ...input,
        createdAt: now,
        updatedAt: now,
      },
    });
  }

  async findBookingById(bookingId: string): Promise<PartnerBooking | null> {
    return this.prisma.partnerBooking.findUnique({ where: { id: bookingId } });
  }

  async listBookingsForUser(userId: string, limit: number): Promise<PartnerBooking[]> {
    return this.prisma.partnerBooking.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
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
    return this.prisma.partnerBooking.update({
      where: { id: bookingId },
      data: {
        status: patch.status,
        ...(patch.partnerReference !== undefined ? { partnerReference: patch.partnerReference } : {}),
        ...(patch.seatSummary !== undefined ? { seatSummary: patch.seatSummary } : {}),
        ...(patch.partnerConfirmedAt !== undefined
          ? { partnerConfirmedAt: patch.partnerConfirmedAt }
          : {}),
        ...(patch.linkedVisitId !== undefined ? { linkedVisitId: patch.linkedVisitId } : {}),
        updatedAt: now,
      },
    });
  }
}
