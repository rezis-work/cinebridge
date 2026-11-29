export type ArchetypeCategorySlug =
  | "sci-fi"
  | "thriller"
  | "drama"
  | "horror"
  | "comedy"
  | "animation"
  | "action"
  | "documentary"
  | "eclectic";

export type DiscoveryLens = "all" | "twins" | "reviewers" | "diary" | "local";

export interface SharedFavoriteTitleDto {
  titleId: string;
  canonicalTitle: string;
  posterUrl: string | null;
}

export interface MemberSearchItemDto {
  userId: string;
  username: string;
  displayName: string;
  bio: string | null;
  avatarAssetKey: string | null;
  accentTheme: string;
  isPrivate: boolean;
  archetype: string;
  archetypeSubline: string;
  archetypeCategory: ArchetypeCategorySlug;
  topGenres: string[];
  followersCount: number;
  watchedCount: number;
  reviewsCount: number;
  reviewHelpfulVotes: number;
  publicDiaryVisitsCount: number;
  countryCode: string | null;
  publicCity: string | null;
  isSameCountry: boolean;
  isSameCity: boolean;
  tasteMatchPct: number | null;
  matchVerdict: string | null;
  matchVectorPowered: boolean;
  sharedTitlesCount: number;
  sharedFavorites: SharedFavoriteTitleDto[];
  viewerIsFollowing: boolean;
  isSelf: boolean;
  pinnedPosters: string[];
  createdAt: string;
}

export interface ViewerDiscoveryContextDto {
  viewerWatchedCount: number;
  viewerRatedCount: number;
  viewerCountryCode: string | null;
  viewerPublicCity: string | null;
  vectorPowered: boolean;
}

export interface MembersDirectoryResponseDto {
  items: MemberSearchItemDto[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  availableArchetypes: Array<{ slug: ArchetypeCategorySlug; label: string }>;
  viewerContext?: ViewerDiscoveryContextDto;
}

export interface TasteTwinsResponseDto {
  twins: MemberSearchItemDto[];
  viewerContext: {
    isSignedIn: boolean;
    watchedCount: number;
    ratedCount: number;
    countryCode: string | null;
    publicCity: string | null;
    vectorPowered: boolean;
  };
}

export interface UniversalTitleItemDto {
  id: string;
  type: "MOVIE" | "SERIES";
  canonicalTitle: string;
  releaseYear: number | null;
  posterUrl: string | null;
  genres: string[];
}

export interface UniversalPersonItemDto {
  id: string;
  canonicalName: string;
  knownForDepartment: string | null;
  profileImageUrl: string | null;
  creditsCount: number;
}

export interface UniversalClubItemDto {
  id: string;
  name: string;
  description: string | null;
  focusGenres: string[];
  memberCount: number;
}

export interface UniversalCollectionItemDto {
  id: string;
  name: string;
  description: string | null;
  ownerUsername: string | null;
  itemCount: number;
}

export interface UniversalSearchResponseDto {
  query: string;
  memberFocused: boolean;
  isDefaultSuggestions: boolean;
  titles: UniversalTitleItemDto[];
  members: MemberSearchItemDto[];
  people: UniversalPersonItemDto[];
  clubs: UniversalClubItemDto[];
  collections: UniversalCollectionItemDto[];
}
