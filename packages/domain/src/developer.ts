export type DeveloperTier = "FREE_SANDBOX" | "DEVELOPER" | "ENTERPRISE";
export type DeveloperAccountStatus = "ACTIVE" | "SUSPENDED";
export type DeveloperScope = "catalog:read" | "releases:read" | "webhooks:manage";
export type WebhookDeliveryStatus = "PENDING" | "DELIVERED" | "FAILED" | "DLQ";

export interface DeveloperAccount {
  id: string;
  userId: string;
  organizationName: string;
  websiteUrl: string | null;
  tier: DeveloperTier;
  status: DeveloperAccountStatus;
  monthlyQuota: number;
  rateLimitPerMinute: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface DeveloperApiKey {
  id: string;
  developerAccountId: string;
  name: string;
  keyPrefix: string;
  keyHash: string;
  scopes: DeveloperScope[];
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

export interface DeveloperUsageRecord {
  developerAccountId: string;
  apiKeyId: string | null;
  monthKey: string;
  endpoint: string;
  requestCount: number;
  errorCount: number;
  lastRequestAt: Date;
}

export interface DeveloperUsageSummary {
  monthKey: string;
  totalRequests: number;
  monthlyQuota: number;
  remainingQuota: number;
  byEndpoint: Array<{ endpoint: string; requestCount: number; errorCount: number }>;
}

export interface DeveloperWebhookEndpoint {
  id: string;
  developerAccountId: string;
  url: string;
  events: string[];
  signingSecret: string;
  isActive: boolean;
  failureCount: number;
  lastDeliveredAt: Date | null;
  createdAt: Date;
}

export interface DeveloperWebhookDelivery {
  id: string;
  endpointId: string;
  eventId: string;
  eventType: string;
  payloadHash: string;
  signatureHeader: string;
  status: WebhookDeliveryStatus;
  attempts: number;
  httpStatus: number | null;
  lastError: string | null;
  createdAt: Date;
}

/**
 * Strictly rights-filtered Title DTO emitted on /v1/developer/* endpoints.
 * Restricted third-party fields are omitted unless their FieldProvenance has redistributable=true.
 */
export interface RedistributableTitleDto {
  id: string;
  type: "MOVIE" | "SERIES";
  slug: string;
  releaseYear: number | null;
  canonicalTitle: string | null;
  originalTitle: string | null;
  overview: string | null;
  runtimeMinutes: number | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  genres: string[];
  originCountries: string[];
  rights: {
    redistributableOnly: true;
    includedRedistributableFields: string[];
    omittedRestrictedFields: string[];
    attributions: string[];
  };
}
