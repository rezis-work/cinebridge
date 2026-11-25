export const TITLE_TYPES = ["MOVIE", "SERIES"] as const;
export type TitleType = (typeof TITLE_TYPES)[number];

export const EXTERNAL_ENTITY_TYPES = ["TITLE", "PERSON", "SEASON", "EPISODE"] as const;
export type ExternalEntityType = (typeof EXTERNAL_ENTITY_TYPES)[number];

export const LICENSE_POLICIES = [
  "NON_COMMERCIAL_ATTRIBUTION",
  "CC_BY_SA_ATTRIBUTION",
  "COMMERCIAL_LICENSED",
  "FIRST_PARTY",
] as const;
export type LicensePolicy = (typeof LICENSE_POLICIES)[number];

export const MEDIA_ASSET_KINDS = [
  "POSTER",
  "BACKDROP",
  "STILL",
  "PROFILE",
  "TRAILER_THUMB",
] as const;
export type MediaAssetKind = (typeof MEDIA_ASSET_KINDS)[number];

export const SYNC_JOB_STATUSES = ["PENDING", "RUNNING", "COMPLETED", "FAILED"] as const;
export type SyncJobStatus = (typeof SYNC_JOB_STATUSES)[number];

export const MERGE_REVIEW_STATUSES = ["PENDING", "MERGED", "KEPT_SEPARATE"] as const;
export type MergeReviewStatus = (typeof MERGE_REVIEW_STATUSES)[number];

export interface Genre {
  id: string;
  slug: string;
  name: string;
}

export interface ExternalIdentifier {
  id: string;
  provider: string;
  entityType: ExternalEntityType;
  externalId: string;
  canonicalEntityId: string;
  titleId: string | null;
  personId: string | null;
  rawUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface FieldProvenance {
  id: string;
  entityType: ExternalEntityType;
  entityId: string;
  fieldName: string;
  provider: string;
  licensePolicy: LicensePolicy;
  attributionText: string;
  redistributable: boolean;
  sourceUpdatedAt: Date | null;
  fetchedAt: Date;
}

export interface MediaAsset {
  id: string;
  titleId: string | null;
  personId: string | null;
  kind: MediaAssetKind;
  provider: string;
  sourceUrl: string;
  width: number | null;
  height: number | null;
  language: string | null;
  licensePolicy: LicensePolicy;
  attributionText: string;
  redistributable: boolean;
}

export interface Release {
  id: string;
  titleId: string;
  countryCode: string;
  releaseDate: Date | null;
  certification: string | null;
  releaseType: string;
  provider: string;
}

export interface Person {
  id: string;
  canonicalName: string;
  knownForDepartment: string | null;
  biography: string | null;
  birthDate: Date | null;
  profileImageUrl: string | null;
  aliases: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface PersonCreditEntry {
  creditId: string;
  department: string;
  roleName: string;
  characterName: string | null;
  billingOrder: number | null;
  title: {
    id: string;
    type: TitleType;
    canonicalTitle: string;
    slug: string;
    releaseYear: number | null;
    posterUrl: string | null;
    backdropUrl: string | null;
    popularityScore: number;
    genres: Genre[];
  };
}

export interface PersonExternalCredit {
  provider: string;
  externalId: string;
  mediaType: TitleType;
  title: string;
  releaseYear: number | null;
  characterName: string | null;
  roleName: string;
  department: string;
  posterUrl: string | null;
  popularityScore: number;
  localTitleId: string | null;
}

export interface PersonSummary {
  id: string;
  canonicalName: string;
  knownForDepartment: string | null;
  profileImageUrl: string | null;
  birthDate: Date | null;
  creditsCount: number;
  knownForTitles: Array<{
    id: string;
    canonicalTitle: string;
    releaseYear: number | null;
    posterUrl: string | null;
    type: TitleType;
  }>;
}

export interface PersonDetail extends Person {
  placeOfBirth?: string | null;
  deathDate?: string | null;
  imdbId?: string | null;
  homepage?: string | null;
  externalIdentifiers: ExternalIdentifier[];
  filmography: PersonCreditEntry[];
  externalCredits?: PersonExternalCredit[];
  attributions: string[];
}

export interface Credit {
  id: string;
  titleId: string;
  personId: string;
  department: string;
  roleName: string;
  characterName: string | null;
  billingOrder: number | null;
  person?: Person;
}

export interface Episode {
  id: string;
  seasonId: string;
  titleId: string;
  episodeNumber: number;
  name: string;
  overview: string | null;
  airDate: Date | null;
  runtimeMinutes: number | null;
  isSpecial: boolean;
  stillUrl: string | null;
}

export interface Season {
  id: string;
  titleId: string;
  seasonNumber: number;
  name: string;
  overview: string | null;
  airDate: Date | null;
  episodeCount: number;
  posterUrl: string | null;
  episodes?: Episode[];
}

export interface Title {
  id: string;
  type: TitleType;
  canonicalTitle: string;
  originalTitle: string | null;
  slug: string;
  overview: string | null;
  releaseYear: number | null;
  releaseDate: Date | null;
  runtimeMinutes: number | null;
  status: string | null;
  originalLanguage: string | null;
  originCountries: string[];
  aliases: string[];
  popularityScore: number;
  seriesStatus: string | null;
  networkName: string | null;
  isTombstoned: boolean;
  tombstonedAt: Date | null;
  tombstoneReason: string | null;
  mergedIntoTitleId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface TitleSummary extends Title {
  genres: Genre[];
  posterUrl: string | null;
  backdropUrl: string | null;
  attributions: string[];
}

export interface TitleDetail extends TitleSummary {
  credits: Array<Credit & { person: Person }>;
  releases: Release[];
  mediaAssets: MediaAsset[];
  externalIdentifiers: ExternalIdentifier[];
  provenance: FieldProvenance[];
  relatedTitles: TitleSummary[];
}

export interface CatalogMergeReview {
  id: string;
  provider: string;
  externalId: string;
  candidateTitleId: string;
  incomingTitle: string;
  incomingYear: number | null;
  incomingRuntime: number | null;
  confidenceScore: number;
  reason: string;
  status: MergeReviewStatus;
  resolvedByUserId: string | null;
  resolvedAt: Date | null;
  createdAt: Date;
}

export interface ProviderConfig {
  id: string;
  providerId: string;
  displayName: string;
  enabled: boolean;
  commercialAllowed: boolean;
  attributionText: string;
  licensePolicy: LicensePolicy;
  dailyQuotaLimit: number;
  cacheTtlSeconds: number;
  updatedAt: Date;
}

export interface SyncJob {
  id: string;
  providerId: string;
  jobType: string;
  status: SyncJobStatus;
  checkpoint: string | null;
  itemsProcessed: number;
  itemsCreated: number;
  itemsUpdated: number;
  duplicatesSkipped: number;
  reviewsQueued: number;
  startedAt: Date;
  finishedAt: Date | null;
  errorMessage: string | null;
  createdAt: Date;
}

export interface ProviderUsage {
  id: string;
  providerId: string;
  usageDate: Date;
  requestCount: number;
  errorCount: number;
  cacheHitCount: number;
}
