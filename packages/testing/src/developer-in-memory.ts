import { randomUUID } from "node:crypto";
import { injectable } from "inversify";
import type {
  DeveloperRepository,
  DeveloperWebhookDispatcher,
} from "@cinebridge/application";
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
import type { InMemoryCatalogRepository } from "./catalog-in-memory.js";

@injectable()
export class InMemoryDeveloperWebhookDispatcher implements DeveloperWebhookDispatcher {
  public readonly deliveries: Array<{
    url: string;
    body: string;
    signatureHeader: string;
    eventId: string;
    eventType: string;
  }> = [];
  public failNextCount = 0;

  async deliver(params: {
    url: string;
    body: string;
    signatureHeader: string;
    eventId: string;
    eventType: string;
  }): Promise<{ ok: boolean; httpStatus: number | null; error?: string }> {
    this.deliveries.push(params);
    if (this.failNextCount > 0) {
      this.failNextCount -= 1;
      return { ok: false, httpStatus: 502, error: "Simulated downstream webhook receiver error" };
    }
    return { ok: true, httpStatus: 200 };
  }
}

@injectable()
export class InMemoryDeveloperRepository implements DeveloperRepository {
  public readonly accounts = new Map<string, DeveloperAccount>();
  public readonly apiKeys = new Map<string, DeveloperApiKey>();
  public readonly usage = new Map<
    string,
    { endpoint: string; requestCount: number; errorCount: number }
  >();
  public readonly webhooks = new Map<string, DeveloperWebhookEndpoint>();
  public readonly deliveries: DeveloperWebhookDelivery[] = [];
  public readonly extraProvenances = new Map<string, FieldProvenance[]>();

  constructor(private readonly catalogRepo?: InMemoryCatalogRepository) {}

  async findAccountByUserId(userId: string): Promise<DeveloperAccount | null> {
    return [...this.accounts.values()].find((a) => a.userId === userId) ?? null;
  }

  async findAccountById(accountId: string): Promise<DeveloperAccount | null> {
    return this.accounts.get(accountId) ?? null;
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
    const acc: DeveloperAccount = {
      id: randomUUID(),
      ...input,
      status: "ACTIVE",
      createdAt: now,
      updatedAt: now,
    };
    this.accounts.set(acc.id, acc);
    return acc;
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
    const key: DeveloperApiKey = {
      id: randomUUID(),
      ...input,
      lastUsedAt: null,
      revokedAt: null,
      createdAt: now,
    };
    this.apiKeys.set(key.id, key);
    return key;
  }

  async findApiKeyByHash(keyHash: string): Promise<DeveloperApiKey | null> {
    return [...this.apiKeys.values()].find((k) => k.keyHash === keyHash) ?? null;
  }

  async listApiKeys(developerAccountId: string): Promise<DeveloperApiKey[]> {
    return [...this.apiKeys.values()]
      .filter((k) => k.developerAccountId === developerAccountId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async revokeApiKey(keyId: string, developerAccountId: string, now: Date): Promise<boolean> {
    const key = this.apiKeys.get(keyId);
    if (!key || key.developerAccountId !== developerAccountId || key.revokedAt) return false;
    key.revokedAt = now;
    return true;
  }

  async touchApiKeyLastUsed(keyId: string, now: Date): Promise<void> {
    const key = this.apiKeys.get(keyId);
    if (key) key.lastUsedAt = now;
  }

  async getMonthlyUsageSummary(
    developerAccountId: string,
    monthKey: string,
    monthlyQuota: number,
  ): Promise<DeveloperUsageSummary> {
    const prefix = `${developerAccountId}:${monthKey}:`;
    const byEndpoint: Array<{ endpoint: string; requestCount: number; errorCount: number }> = [];
    let totalRequests = 0;
    for (const [k, val] of this.usage.entries()) {
      if (k.startsWith(prefix)) {
        byEndpoint.push({ ...val });
        totalRequests += val.requestCount;
      }
    }
    return {
      monthKey,
      totalRequests,
      monthlyQuota,
      remainingQuota: Math.max(0, monthlyQuota - totalRequests),
      byEndpoint,
    };
  }

  async incrementUsage(input: {
    developerAccountId: string;
    apiKeyId: string;
    monthKey: string;
    endpoint: string;
    isError: boolean;
  }): Promise<void> {
    const k = `${input.developerAccountId}:${input.monthKey}:${input.endpoint}`;
    const existing = this.usage.get(k) ?? {
      endpoint: input.endpoint,
      requestCount: 0,
      errorCount: 0,
    };
    if (input.isError) existing.errorCount += 1;
    else existing.requestCount += 1;
    this.usage.set(k, existing);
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
    const ep: DeveloperWebhookEndpoint = {
      id: randomUUID(),
      ...input,
      isActive: true,
      failureCount: 0,
      lastDeliveredAt: null,
      createdAt: now,
    };
    this.webhooks.set(ep.id, ep);
    return ep;
  }

  async listWebhookEndpoints(developerAccountId: string): Promise<DeveloperWebhookEndpoint[]> {
    return [...this.webhooks.values()].filter((w) => w.developerAccountId === developerAccountId);
  }

  async findWebhookEndpointById(
    endpointId: string,
    developerAccountId: string,
  ): Promise<DeveloperWebhookEndpoint | null> {
    const w = this.webhooks.get(endpointId);
    return w && w.developerAccountId === developerAccountId ? w : null;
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
    const rec: DeveloperWebhookDelivery = { id: randomUUID(), ...input, createdAt: now };
    this.deliveries.push(rec);
    const ep = this.webhooks.get(input.endpointId);
    if (ep) {
      if (input.status === "DELIVERED") {
        ep.lastDeliveredAt = now;
        ep.failureCount = 0;
      } else {
        ep.failureCount += 1;
      }
    }
    return rec;
  }

  async listTitleProvenances(titleIds: string[]): Promise<Map<string, FieldProvenance[]>> {
    const map = new Map<string, FieldProvenance[]>();
    for (const titleId of titleIds) {
      const fromCatalog = this.catalogRepo
        ? ((await this.catalogRepo.getTitleDetailById(titleId))?.provenance ?? [])
        : [];
      const extra = this.extraProvenances.get(titleId) ?? [];
      map.set(titleId, [...fromCatalog, ...extra]);
    }
    return map;
  }
}
