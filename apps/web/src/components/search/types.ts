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
  tasteMatchPct: number | null;
  sharedTitlesCount: number;
  viewerIsFollowing: boolean;
  isSelf: boolean;
  pinnedPosters: string[];
  createdAt: string;
}

export interface MembersDirectoryResponseDto {
  items: MemberSearchItemDto[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  availableArchetypes: Array<{ slug: ArchetypeCategorySlug; label: string }>;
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
