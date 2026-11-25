import type { LicensePolicy, MediaAssetKind, TitleType } from "@cinebridge/domain";

/**
 * Capability provider interfaces mandated by the CineBridge specification (Section 08).
 * Implementations live in `packages/integrations` and are multi-injected into capability
 * registries inside the API and Worker composition roots.
 */

export type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

export interface ProviderHealthSnapshot {
  providerId: string;
  displayName: string;
  capability: "movie" | "tv" | "availability" | "trailer" | "cinema" | "ai";
  circuitState: CircuitState;
  consecutiveFailures: number;
  lastError: string | null;
  lastFailureAt: string | null;
  commercialAllowed: boolean;
  licensePolicy: LicensePolicy;
  attributionText: string;
  dailyRequests: number;
  dailyQuotaLimit: number;
}

export interface ProviderDescriptor {
  readonly providerId: string;
  readonly displayName: string;
  readonly attributionRequired: boolean;
  readonly attributionText: string;
  readonly licensePolicy: LicensePolicy;
  readonly commercialAllowed: boolean;
  readonly redistributableFields: readonly string[];
  readonly cacheTtlSeconds: number;
  getHealth(): ProviderHealthSnapshot;
}

export interface NormalizedMediaInput {
  kind: MediaAssetKind;
  sourceUrl: string;
  width?: number | null;
  height?: number | null;
  language?: string | null;
  redistributable?: boolean;
}

export interface NormalizedCreditInput {
  personExternalId: string;
  canonicalName: string;
  knownForDepartment?: string | null;
  profileImageUrl?: string | null;
  department: string;
  roleName: string;
  characterName?: string | null;
  billingOrder?: number | null;
}

export interface NormalizedReleaseInput {
  countryCode: string;
  releaseDate: Date | null;
  certification: string | null;
  releaseType: string;
}

export interface NormalizedEpisodeInput {
  externalId: string;
  episodeNumber: number;
  name: string;
  overview: string | null;
  airDate: Date | null;
  runtimeMinutes: number | null;
  isSpecial: boolean;
  stillUrl: string | null;
}

export interface NormalizedSeasonInput {
  externalId?: string;
  seasonNumber: number;
  name: string;
  overview: string | null;
  airDate: Date | null;
  episodeCount: number;
  posterUrl: string | null;
  episodes: NormalizedEpisodeInput[];
}

export interface NormalizedTitleInput {
  provider: string;
  externalId: string;
  rawUrl?: string | null;
  type: TitleType;
  canonicalTitle: string;
  originalTitle?: string | null;
  overview: string | null;
  releaseYear: number | null;
  releaseDate: Date | null;
  runtimeMinutes: number | null;
  status: string | null;
  originalLanguage: string | null;
  originCountries: string[];
  aliases: string[];
  popularityScore: number;
  seriesStatus?: string | null;
  networkName?: string | null;
  genres: string[];
  crosswalkIds: Array<{ provider: string; externalId: string }>;
  mediaAssets: NormalizedMediaInput[];
  credits: NormalizedCreditInput[];
  releases: NormalizedReleaseInput[];
  seasons?: NormalizedSeasonInput[];
  licensePolicy: LicensePolicy;
  attributionText: string;
  redistributableFields: readonly string[];
  sourceUpdatedAt?: Date | null;
}

export interface MovieMetadataProvider extends ProviderDescriptor {
  searchMovies(query: string, opts?: { locale?: string; limit?: number }): Promise<NormalizedTitleInput[]>;
  getTrendingMovies(opts?: { locale?: string; limit?: number }): Promise<NormalizedTitleInput[]>;
  getMovieByExternalId(externalId: string, locale?: string): Promise<NormalizedTitleInput | null>;
}

export interface TVProvider extends ProviderDescriptor {
  searchSeries(query: string, opts?: { limit?: number }): Promise<NormalizedTitleInput[]>;
  getSeriesByExternalId(externalId: string): Promise<NormalizedTitleInput | null>;
  getScheduledSeries(opts?: { dateIso?: string; limit?: number }): Promise<NormalizedTitleInput[]>;
}

export interface NormalizedOfferInput {
  serviceKey: string;
  serviceName: string;
  serviceLogoUrl?: string | null;
  serviceHomeUrl?: string | null;
  countryCode: string;
  offerType: "SUBSCRIPTION" | "RENT" | "BUY" | "FREE";
  priceMinor: number | null;
  currencyCode: string | null;
  quality: string | null;
  deepLinkUrl: string;
  provider: string;
  attributionText: string;
  lastCheckedAt: Date;
  leavingAt?: Date | null;
}

export interface NormalizedTrailerInput {
  provider: string;
  externalVideoId: string;
  title: string;
  embedUrl: string;
  channelName: string | null;
  language: string | null;
  captionsAvailable: boolean;
  isOfficial: boolean;
  attributionText: string;
  fetchedAt: Date;
}

export interface AvailabilityProvider extends ProviderDescriptor {
  getOffersForTitle(params: {
    imdbId?: string | null;
    tmdbId?: string | null;
    countryCode: string;
  }): Promise<NormalizedOfferInput[]>;
}

export interface TrailerProvider extends ProviderDescriptor {
  getOfficialTrailers(params: {
    title: string;
    releaseYear?: number | null;
    language?: string;
    limit?: number;
  }): Promise<NormalizedTrailerInput[]>;
}

export interface CinemaProvider extends ProviderDescriptor {
  getShowtimes(cinemaExternalId: string, dateIso: string): Promise<unknown[]>;
}

export interface AIProvider extends ProviderDescriptor {
  generateStructured<T>(prompt: string, schemaName: string): Promise<T>;
}

export interface StorageProvider {
  readonly providerId: string;
  ensureBucket?(bucket: string): Promise<void>;
  putObject(params: {
    bucket: string;
    key: string;
    body: Buffer;
    contentType: string;
  }): Promise<void>;
  getObject(bucket: string, key: string): Promise<Buffer | null>;
  createSignedUploadUrl(params: {
    bucket: string;
    key: string;
    contentType: string;
    maxBytes: number;
    expiresInSeconds: number;
  }): Promise<string>;
  createSignedReadUrl(params: {
    bucket: string;
    key: string;
    expiresInSeconds: number;
  }): Promise<string>;
  deleteObject(bucket: string, key: string): Promise<void>;
}

export interface PaymentProvider extends ProviderDescriptor {
  createCheckoutSession(params: { userId: string; planCode: string }): Promise<{ url: string }>;
}

export interface NotificationProvider extends ProviderDescriptor {
  send(params: {
    recipientUserId: string;
    channel: "email" | "push" | "in_app";
    subject: string;
    body: string;
  }): Promise<void>;
}
