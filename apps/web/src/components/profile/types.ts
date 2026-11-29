export type ProfileAccentTheme = "amber" | "rose" | "emerald" | "sky" | "violet";

export interface PublicProfileSummaryDto {
  userId: string;
  username: string;
  displayName: string;
  bio: string | null;
  avatarAssetKey: string | null;
  bannerAssetKey?: string | null;
  accentTheme?: ProfileAccentTheme | string;
  pinnedFavoriteTitleIds?: string[];
  showPassportPublicly?: boolean;
  isPrivate: boolean;
  joinedAt?: string;
  followersCount: number;
  followingCount: number;
  publicCollectionsCount: number;
  reviewsCount: number;
  watchedCount?: number;
  viewerFollows: boolean;
  viewerBlocked: boolean;
  viewerMuted: boolean;
}

export interface ProfileFollowUserDto {
  userId: string;
  username: string;
  displayName: string;
  bio: string | null;
  avatarAssetKey: string | null;
  viewerFollows: boolean;
}

export interface ProfileFavoriteTitleDto {
  titleId: string;
  canonicalTitle: string;
  releaseYear: number | null;
  type: "MOVIE" | "SERIES";
  posterUrl: string | null;
  backdropUrl: string | null;
  rating: number | null;
  isPinned: boolean;
}

export interface ProfileTasteFingerprintDto {
  archetype: string;
  archetypeSubline: string;
  topGenres: Array<{ slug: string; name: string; count: number; pct: number }>;
  ratingDistribution: Array<{ bucket: 1 | 2 | 3 | 4 | 5; count: number; pct: number }>;
  favoriteDecade: string | null;
  averageRating: number | null;
  watchedCount: number;
  favoritesCount: number;
  rewatchCount: number;
}

export interface ProfileTasteMatchDto {
  compatibilityPct: number;
  verdict: string;
  usedVectorSimilarity: boolean;
  sharedFavorites: Array<{
    titleId: string;
    canonicalTitle: string;
    releaseYear: number | null;
    posterUrl: string | null;
    viewerRating: number | null;
    profileRating: number | null;
  }>;
  spicyDisagreement: {
    titleId: string;
    canonicalTitle: string;
    releaseYear: number | null;
    posterUrl: string | null;
    viewerRating: number;
    profileRating: number;
  } | null;
}

export interface ProfilePassportShowcaseDto {
  totalPublicVisits: number;
  distinctCinemas: number;
  monthlyStreak: number;
  topVenue: { name: string; city: string | null; visits: number } | null;
  earnedBadges: Array<{
    code: string;
    titleEn: string;
    descriptionEn: string;
  }>;
  recentPublicStubs: Array<{
    id: string;
    titleId: string;
    canonicalTitle: string;
    releaseYear: number | null;
    posterUrl: string | null;
    cinemaName: string | null;
    city: string | null;
    format: string;
    seat: string | null;
    visitedAt: string;
  }>;
}

export interface ProfileRecentWatchDto {
  titleId: string;
  canonicalTitle: string;
  releaseYear: number | null;
  type: "MOVIE" | "SERIES";
  posterUrl: string | null;
  rating: number | null;
  isFavorite: boolean;
  watchedAt: string | null;
}

export interface ProfileReviewItemDto {
  id: string;
  titleId: string;
  titleName: string;
  titleYear: number | null;
  posterUrl: string | null;
  body: string;
  containsSpoilers: boolean;
  screeningContext: string | null;
  authorRating: number | null;
  helpfulCount: number;
  createdAt: string;
}

export interface ProfileCollectionShowcaseDto {
  id: string;
  name: string;
  description: string | null;
  itemCount: number;
  previewPosters: string[];
  updatedAt: string;
}

export interface ProfileSharedClubDto {
  id: string;
  name: string;
  focusGenres: string[];
  memberCount: number;
}

export interface ProfileActivityPostDto {
  id: string;
  kind: string;
  body: string;
  containsSpoilers: boolean;
  createdAt: string;
  title?: {
    id: string;
    canonicalTitle: string;
    releaseYear: number | null;
    posterUrl: string | null;
  } | null;
  likesCount?: number;
  commentsCount?: number;
}

export interface PublicProfileShowcaseDto {
  profile: PublicProfileSummaryDto;
  canViewFullProfile: boolean;
  heroBackdropUrl: string | null;
  allTimeFour: ProfileFavoriteTitleDto[];
  tasteFingerprint: ProfileTasteFingerprintDto | null;
  tasteMatch: ProfileTasteMatchDto | null;
  passport: ProfilePassportShowcaseDto | null;
  mutualFollowers: ProfileFollowUserDto[];
  totalMutualCount: number;
  sharedClubs: ProfileSharedClubDto[];
  recentWatches: ProfileRecentWatchDto[];
  reviews: ProfileReviewItemDto[];
  publicCollections: ProfileCollectionShowcaseDto[];
  recentActivity: ProfileActivityPostDto[];
}
