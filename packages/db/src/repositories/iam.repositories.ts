import { inject, injectable } from "inversify";
import { Prisma, type PrismaClient } from "@prisma/client";
import type {
  AuditEventRepository,
  CreateAuditEventInput,
  CreateSessionInput,
  CreateUserAccountInput,
  OutboxEventRepository,
  SessionRepository,
  UserRepository,
} from "@cinebridge/application";
import type {
  AuditEvent,
  OutboxEvent,
  Session,
  UserAccount,
} from "@cinebridge/domain";
import { DB_TYPES } from "../client.js";

type AccountQueryResult = Prisma.UserGetPayload<{
  include: { profile: true; preference: true };
}>;

function mapAccount(row: AccountQueryResult | null): UserAccount | null {
  if (!row || !row.profile || !row.preference) return null;
  return {
    user: {
      id: row.id,
      email: row.email,
      passwordHash: row.passwordHash,
      role: row.role,
      emailVerifiedAt: row.emailVerifiedAt,
      mfaEnabled: row.mfaEnabled,
      mfaSecretEncrypted: row.mfaSecretEncrypted,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      deletedAt: row.deletedAt,
    },
    profile: {
      id: row.profile.id,
      userId: row.profile.userId,
      username: row.profile.username,
      displayName: row.profile.displayName,
      bio: row.profile.bio,
      avatarAssetKey: row.profile.avatarAssetKey,
      bannerAssetKey: row.profile.bannerAssetKey,
      accentTheme: (row.profile.accentTheme as "amber" | "rose" | "emerald" | "sky" | "violet") ?? "amber",
      pinnedFavoriteTitleIds: row.profile.pinnedFavoriteTitleIds ?? [],
      showPassportPublicly: row.profile.showPassportPublicly ?? true,
      isPrivate: row.profile.isPrivate,
      createdAt: row.profile.createdAt,
      updatedAt: row.profile.updatedAt,
    },
    preference: {
      id: row.preference.id,
      userId: row.preference.userId,
      locale: row.preference.locale,
      countryCode: row.preference.countryCode,
      currencyCode: row.preference.currencyCode,
      timezone: row.preference.timezone,
      allowAiDiaryUsage: row.preference.allowAiDiaryUsage,
      defaultDiaryVisibility: row.preference.defaultDiaryVisibility,
      selectedStreamingServices: row.preference.selectedStreamingServices,
      updatedAt: row.preference.updatedAt,
    },
  };
}

@injectable()
export class PrismaUserRepository implements UserRepository {
  constructor(@inject(DB_TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  async findAccountById(userId: string): Promise<UserAccount | null> {
    const row = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true, preference: true },
    });
    return mapAccount(row);
  }

  async findAccountByEmail(email: string): Promise<UserAccount | null> {
    const row = await this.prisma.user.findUnique({
      where: { email },
      include: { profile: true, preference: true },
    });
    return mapAccount(row);
  }

  async findAccountByUsername(username: string): Promise<UserAccount | null> {
    const profile = await this.prisma.profile.findUnique({
      where: { username },
      include: {
        user: {
          include: { profile: true, preference: true },
        },
      },
    });
    return profile ? mapAccount(profile.user) : null;
  }

  async existsByEmail(email: string): Promise<boolean> {
    const count = await this.prisma.user.count({ where: { email } });
    return count > 0;
  }

  async existsByUsername(username: string): Promise<boolean> {
    const count = await this.prisma.profile.count({ where: { username } });
    return count > 0;
  }

  async createAccountWithOutbox(input: CreateUserAccountInput): Promise<UserAccount> {
    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: input.email,
          passwordHash: input.passwordHash,
          role: input.role ?? "USER",
          profile: {
            create: {
              username: input.username,
              displayName: input.displayName,
            },
          },
          preference: {
            create: {
              locale: input.locale,
              countryCode: input.countryCode,
              currencyCode: input.currencyCode,
              timezone: input.timezone,
              defaultDiaryVisibility: input.defaultDiaryVisibility,
            },
          },
          consents: {
            create: {
              kind: input.consent.kind,
              granted: true,
              version: input.consent.version,
              ipAddress: input.consent.ipAddress,
            },
          },
        },
        include: {
          profile: true,
          preference: true,
        },
      });

      await tx.outboxEvent.create({
        data: {
          aggregateType: "User",
          aggregateId: user.id,
          eventType: input.outboxEvent.eventType,
          payload: input.outboxEvent.payload as Prisma.InputJsonValue,
        },
      });

      return user;
    });

    const mapped = mapAccount(created);
    if (!mapped) {
      throw new Error("Failed to load created user account relations");
    }
    return mapped;
  }

  async updatePreferences(
    userId: string,
    input: {
      locale?: string;
      countryCode?: string;
      currencyCode?: string;
      timezone?: string;
      allowAiDiaryUsage?: boolean;
      defaultDiaryVisibility?: "PRIVATE" | "UNLISTED" | "FRIENDS" | "PUBLIC";
      selectedStreamingServices?: string[];
    },
  ): Promise<UserAccount | null> {
    const existing = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!existing) return null;

    await this.prisma.preference.update({
      where: { userId },
      data: input,
    });
    return this.findAccountById(userId);
  }

  async updateProfile(
    userId: string,
    input: {
      displayName?: string;
      bio?: string | null;
      avatarAssetKey?: string | null;
      bannerAssetKey?: string | null;
      accentTheme?: "amber" | "rose" | "emerald" | "sky" | "violet";
      pinnedFavoriteTitleIds?: string[];
      showPassportPublicly?: boolean;
      isPrivate?: boolean;
    },
  ): Promise<UserAccount | null> {
    const existing = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!existing) return null;

    await this.prisma.profile.update({
      where: { userId },
      data: input,
    });
    return this.findAccountById(userId);
  }
}

@injectable()
export class PrismaSessionRepository implements SessionRepository {
  constructor(@inject(DB_TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  async create(input: CreateSessionInput): Promise<Session> {
    return this.prisma.session.create({
      data: {
        userId: input.userId,
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
      },
    });
  }

  async findActiveByTokenHash(tokenHash: string, now: Date): Promise<Session | null> {
    return this.prisma.session.findFirst({
      where: {
        tokenHash,
        revokedAt: null,
        expiresAt: { gt: now },
      },
    });
  }

  async touch(sessionId: string, lastUsedAt: Date): Promise<void> {
    await this.prisma.session.update({
      where: { id: sessionId },
      data: { lastUsedAt },
    });
  }

  async revoke(sessionId: string, revokedAt: Date): Promise<void> {
    await this.prisma.session.update({
      where: { id: sessionId },
      data: { revokedAt },
    });
  }

  async revokeAllForUser(userId: string, revokedAt: Date): Promise<void> {
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt },
    });
  }
}

@injectable()
export class PrismaAuditEventRepository implements AuditEventRepository {
  constructor(@inject(DB_TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  async record(input: CreateAuditEventInput): Promise<AuditEvent> {
    const row = await this.prisma.auditEvent.create({
      data: {
        actorUserId: input.actorUserId,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId,
        requestId: input.requestId,
        metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });
    return {
      ...row,
      metadata: (row.metadata as Record<string, unknown>) ?? {},
    };
  }
}

@injectable()
export class PrismaOutboxEventRepository implements OutboxEventRepository {
  constructor(@inject(DB_TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  async claimPendingBatch(limit: number, now: Date): Promise<OutboxEvent[]> {
    const rows = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.$queryRaw<
        Array<{
          id: string;
          aggregate_type: string;
          aggregate_id: string;
          event_type: string;
          payload: Prisma.JsonValue;
          status: OutboxEvent["status"];
          attempts: number;
          next_attempt_at: Date;
          published_at: Date | null;
          last_error: string | null;
          created_at: Date;
        }>
      >(Prisma.sql`
        WITH candidate AS (
          SELECT id
          FROM outbox_events
          WHERE status = 'PENDING' AND next_attempt_at <= ${now}
          ORDER BY created_at ASC
          FOR UPDATE SKIP LOCKED
          LIMIT ${limit}
        )
        UPDATE outbox_events o
        SET status = 'PROCESSING'
        FROM candidate c
        WHERE o.id = c.id
        RETURNING o.*
      `);

      return claimed;
    });

    return rows.map((row) => ({
      id: row.id,
      aggregateType: row.aggregate_type,
      aggregateId: row.aggregate_id,
      eventType: row.event_type,
      payload: (row.payload as Record<string, unknown>) ?? {},
      status: row.status,
      attempts: row.attempts,
      nextAttemptAt: row.next_attempt_at,
      publishedAt: row.published_at,
      lastError: row.last_error,
      createdAt: row.created_at,
    }));
  }

  async markPublished(id: string, publishedAt: Date): Promise<void> {
    await this.prisma.outboxEvent.update({
      where: { id },
      data: {
        status: "PUBLISHED",
        publishedAt,
        lastError: null,
      },
    });
  }

  async markFailed(id: string, errorMessage: string, nextAttemptAt: Date | null): Promise<void> {
    await this.prisma.outboxEvent.update({
      where: { id },
      data: {
        attempts: { increment: 1 },
        lastError: errorMessage.slice(0, 2000),
        status: nextAttemptAt ? "PENDING" : "FAILED",
        ...(nextAttemptAt ? { nextAttemptAt } : {}),
      },
    });
  }
}
