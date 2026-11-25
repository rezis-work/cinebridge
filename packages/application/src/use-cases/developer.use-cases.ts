import { createHash, randomUUID } from "node:crypto";
import { inject, injectable } from "inversify";
import {
  assertApiKeyScope,
  ConflictError,
  ForbiddenError,
  generateDeveloperApiKey,
  generateWebhookSigningSecret,
  hashDeveloperApiKey,
  NotFoundError,
  projectRedistributableTitle,
  RateLimitError,
  signDeveloperOutboundWebhook,
  UnauthorizedError,
  type AuthenticatedPrincipal,
  type DeveloperAccount,
  type DeveloperApiKey,
  type DeveloperScope,
  type DeveloperUsageSummary,
  type DeveloperWebhookDelivery,
  type DeveloperWebhookEndpoint,
  type RedistributableTitleDto,
  type TitleType,
} from "@cinebridge/domain";
import { TYPES } from "../tokens.js";
import type { BillingRepository } from "../ports/billing.js";
import type { CatalogRepository } from "../ports/catalog.js";
import type {
  DeveloperConfig,
  DeveloperRepository,
  DeveloperWebhookDispatcher,
} from "../ports/developer.js";
import type { AuditEventRepository } from "../ports/repositories.js";
import type { Clock } from "../ports/services.js";

function getUtcMonthKey(now: Date): string {
  return now.toISOString().slice(0, 7);
}

export interface AuthenticatedDeveloperContext {
  account: DeveloperAccount;
  apiKey: DeveloperApiKey;
}

@injectable()
export class DeveloperPlatformUseCase {
  constructor(
    @inject(TYPES.DeveloperRepository) private readonly devRepo: DeveloperRepository,
    @inject(TYPES.DeveloperWebhookDispatcher)
    private readonly webhookDispatcher: DeveloperWebhookDispatcher,
    @inject(TYPES.CatalogRepository) private readonly catalogRepo: CatalogRepository,
    @inject(TYPES.BillingRepository) private readonly billingRepo: BillingRepository,
    @inject(TYPES.AuditEventRepository) private readonly auditEvents: AuditEventRepository,
    @inject(TYPES.DeveloperConfig) private readonly config: DeveloperConfig,
    @inject(TYPES.Clock) private readonly clock: Clock,
  ) {}

  // ========================================================
  // Developer Account, Keys, Usage & Webhooks (Portal Auth)
  // ========================================================

  async getMyAccount(principal: AuthenticatedPrincipal): Promise<DeveloperAccount | null> {
    return this.devRepo.findAccountByUserId(principal.userId);
  }

  async createAccount(
    principal: AuthenticatedPrincipal,
    input: { organizationName: string; websiteUrl?: string | null },
    requestId: string | null,
  ): Promise<DeveloperAccount> {
    const existing = await this.devRepo.findAccountByUserId(principal.userId);
    if (existing) {
      throw new ConflictError("Developer account already exists for this user");
    }

    const sub = await this.billingRepo.getSubscriptionByUserId(principal.userId);
    const tier =
      sub?.tier === "BUSINESS"
        ? "ENTERPRISE"
        : sub?.tier === "DEVELOPER"
          ? "DEVELOPER"
          : "FREE_SANDBOX";
    const monthlyQuota =
      tier === "ENTERPRISE"
        ? 500_000
        : tier === "DEVELOPER"
          ? 50_000
          : this.config.defaultMonthlyQuota;

    const account = await this.devRepo.createAccount(
      {
        userId: principal.userId,
        organizationName: input.organizationName.trim(),
        websiteUrl: input.websiteUrl ?? null,
        tier,
        monthlyQuota,
        rateLimitPerMinute: this.config.defaultRateLimitPerMinute,
      },
      this.clock.now(),
    );

    await this.auditEvents.record({
      actorUserId: principal.userId,
      action: "developer.account_created",
      targetType: "DeveloperAccount",
      targetId: account.id,
      requestId,
      metadata: { tier, monthlyQuota },
    });

    return account;
  }

  private async requireAccount(principal: AuthenticatedPrincipal): Promise<DeveloperAccount> {
    const acc = await this.devRepo.findAccountByUserId(principal.userId);
    if (!acc) {
      throw new NotFoundError("DeveloperAccount", principal.userId);
    }
    return acc;
  }

  async listApiKeys(
    principal: AuthenticatedPrincipal,
  ): Promise<Array<Omit<DeveloperApiKey, "keyHash">>> {
    const acc = await this.requireAccount(principal);
    const keys = await this.devRepo.listApiKeys(acc.id);
    return keys.map(({ keyHash: _omit, ...safe }) => safe);
  }

  /**
   * Generates a new API key, stores ONLY its cryptographic HMAC-SHA256 hash,
   * and returns the plaintext key ONCE to the caller.
   */
  async createApiKey(
    principal: AuthenticatedPrincipal,
    input: { name: string; scopes: DeveloperScope[]; expiresInDays?: number | null },
    requestId: string | null,
  ): Promise<{ apiKey: Omit<DeveloperApiKey, "keyHash">; plaintextKey: string }> {
    const acc = await this.requireAccount(principal);
    const now = this.clock.now();
    const { plaintextKey, keyPrefix } = generateDeveloperApiKey();
    const keyHash = hashDeveloperApiKey(plaintextKey, this.config.apiKeyPepper);
    const expiresAt = input.expiresInDays
      ? new Date(now.getTime() + input.expiresInDays * 24 * 60 * 60 * 1000)
      : null;

    const stored = await this.devRepo.createApiKey(
      {
        developerAccountId: acc.id,
        name: input.name.trim(),
        keyPrefix,
        keyHash,
        scopes: [...new Set(input.scopes)],
        expiresAt,
      },
      now,
    );

    await this.auditEvents.record({
      actorUserId: principal.userId,
      action: "developer.api_key_created",
      targetType: "ApiKey",
      targetId: stored.id,
      requestId,
      metadata: { keyPrefix, scopes: stored.scopes },
    });

    const { keyHash: _omit, ...safe } = stored;
    return { apiKey: safe, plaintextKey };
  }

  async revokeApiKey(
    principal: AuthenticatedPrincipal,
    keyId: string,
    requestId: string | null,
  ): Promise<void> {
    const acc = await this.requireAccount(principal);
    const ok = await this.devRepo.revokeApiKey(keyId, acc.id, this.clock.now());
    if (!ok) throw new NotFoundError("ApiKey", keyId);

    await this.auditEvents.record({
      actorUserId: principal.userId,
      action: "developer.api_key_revoked",
      targetType: "ApiKey",
      targetId: keyId,
      requestId,
    });
  }

  async getUsageSummary(principal: AuthenticatedPrincipal): Promise<DeveloperUsageSummary> {
    const acc = await this.requireAccount(principal);
    const monthKey = getUtcMonthKey(this.clock.now());
    return this.devRepo.getMonthlyUsageSummary(acc.id, monthKey, acc.monthlyQuota);
  }

  async listWebhookEndpoints(
    principal: AuthenticatedPrincipal,
  ): Promise<Array<Omit<DeveloperWebhookEndpoint, "signingSecret">>> {
    const acc = await this.requireAccount(principal);
    const list = await this.devRepo.listWebhookEndpoints(acc.id);
    return list.map(({ signingSecret: _omit, ...safe }) => safe);
  }

  async createWebhookEndpoint(
    principal: AuthenticatedPrincipal,
    input: { url: string; events: string[] },
    requestId: string | null,
  ): Promise<{ endpoint: Omit<DeveloperWebhookEndpoint, "signingSecret">; signingSecret: string }> {
    const acc = await this.requireAccount(principal);
    const signingSecret = generateWebhookSigningSecret();
    const created = await this.devRepo.createWebhookEndpoint(
      {
        developerAccountId: acc.id,
        url: input.url,
        events: [...new Set(input.events)],
        signingSecret,
      },
      this.clock.now(),
    );

    await this.auditEvents.record({
      actorUserId: principal.userId,
      action: "developer.webhook_created",
      targetType: "DeveloperWebhookEndpoint",
      targetId: created.id,
      requestId,
      metadata: { url: created.url, events: created.events },
    });

    const { signingSecret: _omit, ...safe } = created;
    return { endpoint: safe, signingSecret };
  }

  async dispatchTestWebhook(
    principal: AuthenticatedPrincipal,
    endpointId: string,
  ): Promise<DeveloperWebhookDelivery> {
    const acc = await this.requireAccount(principal);
    const endpoint = await this.devRepo.findWebhookEndpointById(endpointId, acc.id);
    if (!endpoint) throw new NotFoundError("DeveloperWebhookEndpoint", endpointId);

    const now = this.clock.now();
    const eventId = `evt_cb_${randomUUID().replace(/-/g, "").slice(0, 20)}`;
    const eventType = "developer.webhook.test";
    const body = JSON.stringify({
      id: eventId,
      type: eventType,
      createdAt: now.toISOString(),
      data: {
        developerAccountId: acc.id,
        message: "CineBridge signed developer webhook test payload",
      },
    });
    const payloadHash = createHash("sha256").update(body).digest("hex");
    const signatureHeader = signDeveloperOutboundWebhook(
      body,
      endpoint.signingSecret,
      Math.floor(now.getTime() / 1000),
    );

    const maxAttempts = Math.max(1, this.config.webhookMaxRetries + 1);
    let attempts = 0;
    let httpStatus: number | null = null;
    let lastError: string | null = null;
    let delivered = false;

    while (attempts < maxAttempts && !delivered) {
      attempts += 1;
      const res = await this.webhookDispatcher.deliver({
        url: endpoint.url,
        body,
        signatureHeader,
        eventId,
        eventType,
      });
      httpStatus = res.httpStatus;
      if (res.ok) {
        delivered = true;
        lastError = null;
      } else {
        lastError = res.error ?? `HTTP ${res.httpStatus ?? "NETWORK_ERROR"}`;
      }
    }

    return this.devRepo.recordWebhookDelivery(
      {
        endpointId: endpoint.id,
        eventId,
        eventType,
        payloadHash,
        signatureHeader,
        status: delivered ? "DELIVERED" : "DLQ",
        attempts,
        httpStatus,
        lastError,
      },
      now,
    );
  }

  // ========================================================
  // X-API-Key Auth, Scope Isolation & Quota Metering
  // ========================================================

  async authenticateApiKey(
    rawApiKey: string | undefined,
    requiredScope: DeveloperScope,
    endpoint: string,
  ): Promise<AuthenticatedDeveloperContext> {
    if (!rawApiKey) {
      throw new UnauthorizedError("Missing X-API-Key header", "MISSING_API_KEY");
    }

    const keyHash = hashDeveloperApiKey(rawApiKey.trim(), this.config.apiKeyPepper);
    const apiKey = await this.devRepo.findApiKeyByHash(keyHash);
    if (!apiKey || apiKey.revokedAt) {
      throw new UnauthorizedError("Invalid or revoked API key", "INVALID_API_KEY");
    }

    const now = this.clock.now();
    if (apiKey.expiresAt && apiKey.expiresAt.getTime() <= now.getTime()) {
      throw new UnauthorizedError("API key has expired", "API_KEY_EXPIRED");
    }

    const account = await this.devRepo.findAccountById(apiKey.developerAccountId);
    if (!account || account.status !== "ACTIVE") {
      throw new ForbiddenError("Developer account is suspended", "DEVELOPER_SUSPENDED");
    }

    // Scope check BEFORE quota consumption
    assertApiKeyScope(apiKey.scopes, requiredScope);

    // Monthly quota check
    const monthKey = getUtcMonthKey(now);
    const usage = await this.devRepo.getMonthlyUsageSummary(
      account.id,
      monthKey,
      account.monthlyQuota,
    );
    if (usage.totalRequests >= account.monthlyQuota) {
      await this.devRepo.incrementUsage(
        {
          developerAccountId: account.id,
          apiKeyId: apiKey.id,
          monthKey,
          endpoint,
          isError: true,
        },
        now,
      );
      throw new RateLimitError("Monthly Developer API quota exceeded");
    }

    await Promise.all([
      this.devRepo.touchApiKeyLastUsed(apiKey.id, now),
      this.devRepo.incrementUsage(
        {
          developerAccountId: account.id,
          apiKeyId: apiKey.id,
          monthKey,
          endpoint,
          isError: false,
        },
        now,
      ),
    ]);

    return { account, apiKey };
  }

  // ========================================================
  // Strictly Rights-Filtered Developer Data Endpoints
  // ========================================================

  async listRedistributableTitles(
    rawApiKey: string | undefined,
    params: {
      q?: string;
      type?: TitleType;
      yearFrom?: number;
      yearTo?: number;
      cursor?: string;
      limit: number;
    },
  ): Promise<{ items: RedistributableTitleDto[]; nextCursor: string | null }> {
    await this.authenticateApiKey(rawApiKey, "catalog:read", "/v1/developer/catalog/titles");

    const page = await this.catalogRepo.searchTitles({
      q: params.q,
      type: params.type,
      yearFrom: params.yearFrom,
      yearTo: params.yearTo,
      cursor: params.cursor,
      limit: params.limit,
    });

    const provMap = await this.devRepo.listTitleProvenances(page.items.map((t) => t.id));
    return {
      items: page.items.map((title) =>
        projectRedistributableTitle(title, provMap.get(title.id) ?? []),
      ),
      nextCursor: page.nextCursor,
    };
  }

  async getRedistributableTitle(
    rawApiKey: string | undefined,
    titleId: string,
  ): Promise<RedistributableTitleDto> {
    await this.authenticateApiKey(rawApiKey, "catalog:read", "/v1/developer/catalog/titles/:id");

    const detail = await this.catalogRepo.getTitleDetailById(titleId);
    if (!detail || detail.isTombstoned) {
      throw new NotFoundError("Title", titleId);
    }

    const provMap = await this.devRepo.listTitleProvenances([detail.id]);
    return projectRedistributableTitle(detail, provMap.get(detail.id) ?? []);
  }

  async listUpcomingReleases(rawApiKey: string | undefined, limit = 20) {
    await this.authenticateApiKey(rawApiKey, "releases:read", "/v1/developer/releases/upcoming");

    const now = this.clock.now();
    const toDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const episodes = await this.catalogRepo.getUpcomingEpisodes({
      fromDate: now,
      toDate,
      limit,
    });

    // Emit strictly non-restricted structural release metadata (no third-party synopsis/images)
    return {
      items: episodes.map((e) => ({
        episodeId: e.episode.id,
        seriesId: e.series.id,
        seriesSlug: e.series.slug,
        seasonNumber: e.seasonNumber,
        episodeNumber: e.episode.episodeNumber,
        airDate: e.episode.airDate?.toISOString() ?? null,
        redistributableOnly: true,
      })),
    };
  }
}
