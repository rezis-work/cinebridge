import { inject, injectable } from "inversify";
import type { PrismaClient } from "@prisma/client";
import type { DeveloperRepository } from "@cinebridge/application";
import type {
  DeveloperAccount,
  DeveloperApiKey,
  DeveloperScope,
  DeveloperTier,
  DeveloperUsageSummary,
  DeveloperWebhookDelivery,
  DeveloperWebhookEndpoint,
  FieldProvenance,
  WebhookDeliveryStatus,
} from "@cinebridge/domain";
import { DB_TYPES } from "../client.js";

@injectable()
export class PrismaDeveloperRepository implements DeveloperRepository {
  constructor(@inject(DB_TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  async findAccountByUserId(userId: string): Promise<DeveloperAccount | null> {
    return this.prisma.developerAccount.findUnique({ where: { userId } });
  }

  async findAccountById(accountId: string): Promise<DeveloperAccount | null> {
    return this.prisma.developerAccount.findUnique({ where: { id: accountId } });
  }

  async createAccount(
    input: {
      userId: string;
      organizationName: string;
      websiteUrl: string | null;
      tier: DeveloperTier;
      monthlyQuota: number;
      rateLimitPerMinute: number;
    },
    now: Date,
  ): Promise<DeveloperAccount> {
    return this.prisma.developerAccount.create({
      data: { ...input, createdAt: now, updatedAt: now },
    });
  }

  async createApiKey(
    input: {
      developerAccountId: string;
      name: string;
      keyPrefix: string;
      keyHash: string;
      scopes: DeveloperScope[];
      expiresAt: Date | null;
    },
    now: Date,
  ): Promise<DeveloperApiKey> {
    const row = await this.prisma.apiKey.create({
      data: { ...input, createdAt: now },
    });
    return { ...row, scopes: row.scopes as DeveloperScope[] };
  }

  async findApiKeyByHash(keyHash: string): Promise<DeveloperApiKey | null> {
    const row = await this.prisma.apiKey.findUnique({ where: { keyHash } });
    return row ? { ...row, scopes: row.scopes as DeveloperScope[] } : null;
  }

  async listApiKeys(developerAccountId: string): Promise<DeveloperApiKey[]> {
    const rows = await this.prisma.apiKey.findMany({
      where: { developerAccountId },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => ({ ...r, scopes: r.scopes as DeveloperScope[] }));
  }

  async revokeApiKey(keyId: string, developerAccountId: string, now: Date): Promise<boolean> {
    const res = await this.prisma.apiKey.updateMany({
      where: { id: keyId, developerAccountId, revokedAt: null },
      data: { revokedAt: now },
    });
    return res.count > 0;
  }

  async touchApiKeyLastUsed(keyId: string, now: Date): Promise<void> {
    await this.prisma.apiKey.update({
      where: { id: keyId },
      data: { lastUsedAt: now },
    });
  }

  async getMonthlyUsageSummary(
    developerAccountId: string,
    monthKey: string,
    monthlyQuota: number,
  ): Promise<DeveloperUsageSummary> {
    const rows = await this.prisma.apiUsage.findMany({
      where: { developerAccountId, monthKey },
      orderBy: { requestCount: "desc" },
    });
    const totalRequests = rows.reduce((sum, r) => sum + r.requestCount, 0);
    return {
      monthKey,
      totalRequests,
      monthlyQuota,
      remainingQuota: Math.max(0, monthlyQuota - totalRequests),
      byEndpoint: rows.map((r) => ({
        endpoint: r.endpoint,
        requestCount: r.requestCount,
        errorCount: r.errorCount,
      })),
    };
  }

  async incrementUsage(
    input: {
      developerAccountId: string;
      apiKeyId: string;
      monthKey: string;
      endpoint: string;
      isError: boolean;
    },
    now: Date,
  ): Promise<void> {
    await this.prisma.apiUsage.upsert({
      where: {
        developerAccountId_monthKey_endpoint: {
          developerAccountId: input.developerAccountId,
          monthKey: input.monthKey,
          endpoint: input.endpoint,
        },
      },
      create: {
        developerAccountId: input.developerAccountId,
        apiKeyId: input.apiKeyId,
        monthKey: input.monthKey,
        endpoint: input.endpoint,
        requestCount: input.isError ? 0 : 1,
        errorCount: input.isError ? 1 : 0,
        lastRequestAt: now,
      },
      update: {
        apiKeyId: input.apiKeyId,
        requestCount: input.isError ? undefined : { increment: 1 },
        errorCount: input.isError ? { increment: 1 } : undefined,
        lastRequestAt: now,
      },
    });
  }

  async createWebhookEndpoint(
    input: {
      developerAccountId: string;
      url: string;
      events: string[];
      signingSecret: string;
    },
    now: Date,
  ): Promise<DeveloperWebhookEndpoint> {
    return this.prisma.developerWebhookEndpoint.create({
      data: { ...input, createdAt: now },
    });
  }

  async listWebhookEndpoints(developerAccountId: string): Promise<DeveloperWebhookEndpoint[]> {
    return this.prisma.developerWebhookEndpoint.findMany({
      where: { developerAccountId },
      orderBy: { createdAt: "desc" },
    });
  }

  async findWebhookEndpointById(
    endpointId: string,
    developerAccountId: string,
  ): Promise<DeveloperWebhookEndpoint | null> {
    return this.prisma.developerWebhookEndpoint.findFirst({
      where: { id: endpointId, developerAccountId },
    });
  }

  async recordWebhookDelivery(
    input: {
      endpointId: string;
      eventId: string;
      eventType: string;
      payloadHash: string;
      signatureHeader: string;
      status: WebhookDeliveryStatus;
      attempts: number;
      httpStatus: number | null;
      lastError: string | null;
    },
    now: Date,
  ): Promise<DeveloperWebhookDelivery> {
    const delivery = await this.prisma.developerWebhookDelivery.create({
      data: { ...input, createdAt: now },
    });

    await this.prisma.developerWebhookEndpoint.update({
      where: { id: input.endpointId },
      data:
        input.status === "DELIVERED"
          ? { lastDeliveredAt: now, failureCount: 0 }
          : { failureCount: { increment: 1 } },
    });

    return delivery;
  }

  async listTitleProvenances(titleIds: string[]): Promise<Map<string, FieldProvenance[]>> {
    const map = new Map<string, FieldProvenance[]>();
    if (titleIds.length === 0) return map;

    const rows = await this.prisma.fieldProvenance.findMany({
      where: { entityType: "TITLE", entityId: { in: titleIds } },
    });

    for (const row of rows) {
      const list = map.get(row.entityId) ?? [];
      list.push(row);
      map.set(row.entityId, list);
    }
    return map;
  }
}
