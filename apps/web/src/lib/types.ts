export interface TitleSummaryDto {
  id: string;
  type: "MOVIE" | "SERIES";
  canonicalTitle: string;
  originalTitle: string | null;
  slug: string;
  overview: string | null;
  releaseYear: number | null;
  releaseDate: string | null;
  runtimeMinutes: number | null;
  status: string | null;
  originalLanguage: string | null;
  originCountries: string[];
  popularityScore: number;
  seriesStatus: string | null;
  networkName: string | null;
  genres: Array<{ id: string; slug: string; name: string }>;
  posterUrl: string | null;
  backdropUrl: string | null;
  attributions: string[];
}

export interface DegradedSourceDto {
  providerId: string;
  reason: string;
  staleFallbackUsed: boolean;
}

export type CatalogSortOption =
  | "popularity"
  | "newest"
  | "oldest"
  | "title_asc"
  | "title_desc"
  | "runtime_asc"
  | "runtime_desc";

export interface CatalogSearchResultDto {
  items: TitleSummaryDto[];
  totalCount?: number;
  page?: number;
  pageSize?: number;
  totalPages?: number;
  hasPrevPage?: boolean;
  hasNextPage?: boolean;
  nextCursor: string | null;
  sources: string[];
  attributions: string[];
  degradedSources: DegradedSourceDto[];
}

export interface CatalogFacetsDto {
  totalTitles: number;
  moviesCount: number;
  seriesCount: number;
  genres: Array<{ slug: string; name: string; count: number }>;
  languages: Array<{ code: string; count: number }>;
  yearRange: { min: number | null; max: number | null };
}

export interface TitleDetailDto extends TitleSummaryDto {
  credits: Array<{
    id: string;
    department: string;
    roleName: string;
    characterName: string | null;
    billingOrder: number | null;
    person: {
      id: string;
      canonicalName: string;
      knownForDepartment: string | null;
      profileImageUrl: string | null;
    };
  }>;
  releases: Array<{
    countryCode: string;
    releaseDate: string | null;
    certification: string | null;
    releaseType: string;
    provider: string;
  }>;
  provenance: Array<{
    fieldName: string;
    provider: string;
    licensePolicy: string;
    attributionText: string;
    redistributable: boolean;
    fetchedAt: string;
  }>;
  relatedTitles: TitleSummaryDto[];
}

export interface AvailabilityResponseDto {
  titleId: string;
  countryCode: string;
  offers: Array<{
    id: string;
    countryCode: string;
    offerType: "SUBSCRIPTION" | "RENT" | "BUY" | "FREE";
    priceMinor: number | null;
    currencyCode: string | null;
    quality: string | null;
    deepLinkUrl: string;
    provider: string;
    attributionText: string;
    lastCheckedAt: string;
    leavingAt: string | null;
    matchesUserSubscription: boolean;
    service: {
      id: string;
      providerKey: string;
      name: string;
      logoUrl: string | null;
      homeUrl: string | null;
    };
  }>;
  userSelectedServices: string[];
  lastCheckedAt: string | null;
  sources: string[];
  attributions: string[];
  degradedSources: DegradedSourceDto[];
}

export interface TrailersResponseDto {
  titleId: string;
  trailers: Array<{
    id: string;
    provider: string;
    externalVideoId: string;
    title: string;
    embedUrl: string;
    channelName: string | null;
    captionsAvailable: boolean;
    isOfficial: boolean;
    attributionText: string;
  }>;
  attributions: string[];
  degradedSources: DegradedSourceDto[];
}

export interface CurrentAccountDto {
  user: {
    id: string;
    email: string;
    role: "USER" | "MODERATOR" | "ADMIN";
    emailVerifiedAt: string | null;
    mfaEnabled: boolean;
    createdAt: string;
  };
  profile: {
    id: string;
    username: string;
    displayName: string;
    bio: string | null;
    avatarAssetKey: string | null;
    bannerAssetKey?: string | null;
    accentTheme?: "amber" | "rose" | "emerald" | "sky" | "violet";
    pinnedFavoriteTitleIds?: string[];
    showPassportPublicly?: boolean;
    isPrivate: boolean;
  };
  preference: {
    locale: string;
    countryCode: string;
    currencyCode: string;
    timezone: string;
    allowAiDiaryUsage: boolean;
    defaultDiaryVisibility: "PRIVATE" | "UNLISTED" | "FRIENDS" | "PUBLIC";
    selectedStreamingServices: string[];
  };
}
