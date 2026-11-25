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

export interface DeveloperConfig {
  apiKeyPepper: string;
  defaultMonthlyQuota: number;
  defaultRateLimitPerMinute: number;
  webhookMaxRetries: number;
}

export interface DeveloperWebhookDispatcher {
  deliver(params: {
    url: string;
    body: string;
    signatureHeader: string;
    eventId: string;
    eventType: string;
  }): Promise<{ ok: boolean; httpStatus: number | null; error?: string }>;
}

export interface DeveloperRepository {
  findAccountByUserId(userId: string): Promise<DeveloperAccount | null>;
  findAccountById(accountId: string): Promise<DeveloperAccount | null>;
  createAccount(
    input: {
      userId: string;
      organizationName: string;
      websiteUrl: string | null;
      tier: DeveloperTier;
      monthlyQuota: number;
      rateLimitPerMinute: number;
    },
    now: Date,
  ): Promise<DeveloperAccount>;

  createApiKey(
    input: {
      developerAccountId: string;
      name: string;
      keyPrefix: string;
      keyHash: string;
      scopes: DeveloperScope[];
      expiresAt: Date | null;
    },
    now: Date,
  ): Promise<DeveloperApiKey>;
  findApiKeyByHash(keyHash: string): Promise<DeveloperApiKey | null>;
  listApiKeys(developerAccountId: string): Promise<DeveloperApiKey[]>;
  revokeApiKey(keyId: string, developerAccountId: string, now: Date): Promise<boolean>;
  touchApiKeyLastUsed(keyId: string, now: Date): Promise<void>;

  getMonthlyUsageSummary(
    developerAccountId: string,
    monthKey: string,
    monthlyQuota: number,
  ): Promise<DeveloperUsageSummary>;
  incrementUsage(
    input: {
      developerAccountId: string;
      apiKeyId: string;
      monthKey: string;
      endpoint: string;
      isError: boolean;
    },
    now: Date,
  ): Promise<void>;

  createWebhookEndpoint(
    input: {
      developerAccountId: string;
      url: string;
      events: string[];
      signingSecret: string;
    },
    now: Date,
  ): Promise<DeveloperWebhookEndpoint>;
  listWebhookEndpoints(developerAccountId: string): Promise<DeveloperWebhookEndpoint[]>;
  findWebhookEndpointById(
    endpointId: string,
    developerAccountId: string,
  ): Promise<DeveloperWebhookEndpoint | null>;
  recordWebhookDelivery(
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
  ): Promise<DeveloperWebhookDelivery>;

  listTitleProvenances(titleIds: string[]): Promise<Map<string, FieldProvenance[]>>;
}
