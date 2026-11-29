import type {
  CatalogMergeReview,
  Episode,
  ExistingTitleCandidate,
  LicensePolicy,
  MergeReviewStatus,
  PersonDetail,
  PersonSummary,
  ProviderConfig,
  ProviderUsage,
  Season,
  SyncJob,
  SyncJobStatus,
  TitleDetail,
  TitleSummary,
  TitleType,
} from "@cinebridge/domain";
import type { NormalizedTitleInput } from "./providers.js";

export type CatalogSortOption =
  | "popularity"
  | "newest"
  | "oldest"
  | "title_asc"
  | "title_desc"
  | "runtime_asc"
  | "runtime_desc";

export interface CatalogSearchParams {
  q?: string;
  type?: TitleType;
  genre?: string;
  genres?: string[];
  yearFrom?: number;
  yearTo?: number;
  runtimeMin?: number;
  runtimeMax?: number;
  country?: string;
  language?: string;
  status?: string;
  sort?: CatalogSortOption;
  page?: number;
  cursor?: string;
  limit: number;
}

export interface CatalogSearchPage {
  items: TitleSummary[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  hasPrevPage: boolean;
  hasNextPage: boolean;
  nextCursor: string | null;
}

export interface CatalogFacets {
  totalTitles: number;
  moviesCount: number;
  seriesCount: number;
  genres: Array<{ slug: string; name: string; count: number }>;
  languages: Array<{ code: string; count: number }>;
  yearRange: { min: number | null; max: number | null };
}

export interface UpcomingEpisodeItem {
  episode: Episode;
  seasonNumber: number;
  series: {
    id: string;
    canonicalTitle: string;
    slug: string;
    posterUrl: string | null;
    networkName: string | null;
  };
}

export interface CalendarReleaseItem {
  id: string;
  canonicalTitle: string;
  type: TitleType;
  releaseDate: string;
  releaseYear: number | null;
  runtimeMinutes: number | null;
  posterUrl: string | null;
  genres: string[];
  popularityScore: number;
  dayOfMonth: number;
  yearsAgo?: number;
}

export interface CalendarFeedResult {
  year: number;
  month: number;
  monthReleases: CalendarReleaseItem[];
  upcomingReleases: CalendarReleaseItem[];
  episodes: UpcomingEpisodeItem[];
  anniversaries: CalendarReleaseItem[];
}

export interface UpsertCatalogTitleResult {
  titleId: string;
  action: "created" | "updated";
}

export interface PeopleSearchParams {
  q?: string;
  department?: string;
  page?: number;
  limit: number;
}

export interface PeopleSearchPage {
  items: PersonSummary[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  hasPrevPage: boolean;
  hasNextPage: boolean;
}

export interface UpdatePersonMetadataInput {
  knownForDepartment?: string | null;
  biography?: string | null;
  birthDate?: Date | null;
  profileImageUrl?: string | null;
  aliases?: string[];
}

export interface CatalogRepository {
  findTitleIdByExternalId(provider: string, externalId: string): Promise<string | null>;
  findDeduplicationCandidates(input: {
    type: TitleType;
    canonicalTitle: string;
    crosswalkIds: Array<{ provider: string; externalId: string }>;
  }): Promise<ExistingTitleCandidate[]>;
  upsertCanonicalTitle(
    input: NormalizedTitleInput,
    existingTitleId: string | null,
    now: Date,
  ): Promise<UpsertCatalogTitleResult>;
  createMergeReview(input: {
    provider: string;
    externalId: string;
    candidateTitleId: string;
    incomingTitle: string;
    incomingYear: number | null;
    incomingRuntime: number | null;
    confidenceScore: number;
    reason: string;
  }): Promise<CatalogMergeReview>;
  listPendingMergeReviews(limit: number): Promise<CatalogMergeReview[]>;
  resolveMergeReview(input: {
    reviewId: string;
    decision: Exclude<MergeReviewStatus, "PENDING">;
    resolvedByUserId: string;
    resolvedAt: Date;
  }): Promise<CatalogMergeReview | null>;
  searchTitles(params: CatalogSearchParams): Promise<CatalogSearchPage>;
  getCatalogFacets?(): Promise<CatalogFacets>;
  searchPeople?(params: PeopleSearchParams): Promise<PeopleSearchPage>;
  getPersonDetailById?(personId: string): Promise<PersonDetail | null>;
  updatePersonMetadata?(personId: string, input: UpdatePersonMetadataInput): Promise<void>;
  getTrendingTitles(params: { type?: TitleType; limit: number }): Promise<TitleSummary[]>;
  getTitleSummariesByIds?(titleIds: string[]): Promise<TitleSummary[]>;
  findCompletedDirectorsByWatchedTitles?(
    watchedTitleIds: string[],
  ): Promise<Array<{ personId: string; canonicalName: string; totalTitles: number }>>;
  getTitleDetailById(titleId: string): Promise<TitleDetail | null>;
  getSeriesSeasons(titleId: string): Promise<{ seriesId: string; seasons: Season[] } | null>;
  getUpcomingEpisodes(params: {
    fromDate: Date;
    toDate: Date;
    limit: number;
  }): Promise<UpcomingEpisodeItem[]>;
  getCalendarFeed?(params: {
    year: number;
    month: number;
    now: Date;
  }): Promise<CalendarFeedResult>;
  tombstoneByProvider(provider: string, reason: string, now: Date): Promise<number>;
}

export interface ProviderOpsRepository {
  upsertProviderConfig(input: {
    providerId: string;
    displayName: string;
    enabled: boolean;
    commercialAllowed: boolean;
    attributionText: string;
    licensePolicy: LicensePolicy;
    dailyQuotaLimit: number;
    cacheTtlSeconds: number;
  }): Promise<ProviderConfig>;
  listProviderConfigs(): Promise<ProviderConfig[]>;
  createSyncJob(input: {
    providerId: string;
    jobType: string;
    checkpoint?: string | null;
    startedAt: Date;
  }): Promise<SyncJob>;
  finishSyncJob(input: {
    jobId: string;
    status: Extract<SyncJobStatus, "COMPLETED" | "FAILED">;
    checkpoint?: string | null;
    itemsProcessed: number;
    itemsCreated: number;
    itemsUpdated: number;
    duplicatesSkipped: number;
    reviewsQueued: number;
    finishedAt: Date;
    errorMessage?: string | null;
  }): Promise<SyncJob>;
  listRecentSyncJobs(limit: number): Promise<SyncJob[]>;
  incrementUsage(input: {
    providerId: string;
    usageDate: Date;
    requests?: number;
    errors?: number;
    cacheHits?: number;
  }): Promise<ProviderUsage>;
  getTodayUsage(usageDate: Date): Promise<ProviderUsage[]>;
}

export interface CacheEntry<T> {
  value: T;
  storedAt: number;
  expiresAt: number;
}

export interface CacheService {
  get<T>(key: string): Promise<CacheEntry<T> | null>;
  set<T>(key: string, value: T, ttlSeconds: number): Promise<void>;
}

export interface CatalogRuntimeConfig {
  commercialMode: boolean;
}
