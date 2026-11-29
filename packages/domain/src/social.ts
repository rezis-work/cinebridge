export const POST_KINDS = [
  "REVIEW",
  "RECOMMENDATION",
  "COLLECTION",
  "VISIT_CARD",
  "POLL",
  "QUESTION",
] as const;
export type PostKind = (typeof POST_KINDS)[number];

export const REACTION_TARGET_TYPES = ["POST", "REVIEW", "COMMENT"] as const;
export type ReactionTargetType = (typeof REACTION_TARGET_TYPES)[number];

export const REACTION_KINDS = ["LIKE", "HELPFUL", "BOOKMARK"] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];

export const REPORT_TARGET_TYPES = ["POST", "REVIEW", "COMMENT", "COLLECTION", "USER"] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

export const REPORT_REASONS = [
  "SPAM",
  "HARASSMENT",
  "UNMARKED_SPOILER",
  "COPYRIGHT",
  "INAPPROPRIATE",
  "OTHER",
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_STATUSES = [
  "OPEN",
  "UNDER_REVIEW",
  "RESOLVED_REMOVED",
  "RESOLVED_DISMISSED",
  "APPEALED",
] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const MODERATION_ACTIONS = [
  "REMOVE_CONTENT",
  "DISMISS_REPORT",
  "WARN_USER",
  "SUSPEND_USER",
  "RESTORE_CONTENT",
] as const;
export type ModerationActionKind = (typeof MODERATION_ACTIONS)[number];

export const NOTIFICATION_KINDS = [
  "NEW_FOLLOWER",
  "POST_COMMENT",
  "POST_LIKE",
  "REVIEW_HELPFUL",
  "VISIT_INVITE",
  "COLLECTION_INVITE",
  "MODERATION_UPDATE",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export interface PublicProfileSummary {
  userId: string;
  username: string;
  displayName: string;
  bio: string | null;
  avatarAssetKey: string | null;
  bannerAssetKey?: string | null;
  accentTheme?: string;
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

export interface ProfileFollowUser {
  userId: string;
  username: string;
  displayName: string;
  bio: string | null;
  avatarAssetKey: string | null;
  viewerFollows: boolean;
}

export interface ProfileFavoriteTitle {
  titleId: string;
  canonicalTitle: string;
  releaseYear: number | null;
  type: "MOVIE" | "SERIES";
  posterUrl: string | null;
  backdropUrl: string | null;
  rating: number | null;
  isPinned: boolean;
}

export interface ProfileTasteFingerprint {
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

export interface ProfileTasteMatch {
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

export interface ProfilePassportShowcase {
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

export interface ProfileRecentWatch {
  titleId: string;
  canonicalTitle: string;
  releaseYear: number | null;
  type: "MOVIE" | "SERIES";
  posterUrl: string | null;
  rating: number | null;
  isFavorite: boolean;
  watchedAt: string | null;
}

export interface ProfileReviewItem {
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

export interface ProfileCollectionShowcase {
  id: string;
  name: string;
  description: string | null;
  itemCount: number;
  previewPosters: string[];
  updatedAt: string;
}

export interface ProfileSharedClub {
  id: string;
  name: string;
  focusGenres: string[];
  memberCount: number;
}

export interface PublicProfileShowcase {
  profile: PublicProfileSummary;
  canViewFullProfile: boolean;
  heroBackdropUrl: string | null;
  allTimeFour: ProfileFavoriteTitle[];
  tasteFingerprint: ProfileTasteFingerprint | null;
  tasteMatch: ProfileTasteMatch | null;
  passport: ProfilePassportShowcase | null;
  mutualFollowers: ProfileFollowUser[];
  totalMutualCount: number;
  sharedClubs: ProfileSharedClub[];
  recentWatches: ProfileRecentWatch[];
  reviews: ProfileReviewItem[];
  publicCollections: ProfileCollectionShowcase[];
  recentActivity: Post[];
}

export interface Review {
  id: string;
  userId: string;
  titleId: string;
  visitId: string | null;
  body: string;
  containsSpoilers: boolean;
  screeningContext: string | null;
  helpfulCount: number;
  isRemoved: boolean;
  removedReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  author?: {
    userId: string;
    username: string;
    displayName: string;
  };
  authorRating?: number | null;
}

export interface PlatformAggregateRating {
  titleId: string;
  sourceLabel: "CineBridge Community Rating";
  ratingCount: number;
  minimumCountThreshold: number;
  meetsMinimumThreshold: boolean;
  averageScore: number | null;
}

export interface Post {
  id: string;
  authorId: string;
  kind: PostKind;
  titleId: string | null;
  collectionId: string | null;
  visitId: string | null;
  reviewId: string | null;
  body: string;
  containsSpoilers: boolean;
  pollOptions: string[] | null;
  isRemoved: boolean;
  createdAt: Date;
  updatedAt: Date;
  author?: {
    userId: string;
    username: string;
    displayName: string;
  };
  title?: {
    id: string;
    canonicalTitle: string;
    releaseYear: number | null;
    posterUrl: string | null;
  } | null;
  likesCount?: number;
  commentsCount?: number;
  viewerLiked?: boolean;
  viewerBookmarked?: boolean;
}

export interface Comment {
  id: string;
  postId: string;
  authorId: string;
  parentCommentId: string | null;
  body: string;
  containsSpoilers: boolean;
  isRemoved: boolean;
  createdAt: Date;
  updatedAt: Date;
  author?: {
    userId: string;
    username: string;
    displayName: string;
  };
}

export interface Reaction {
  id: string;
  userId: string;
  targetType: ReactionTargetType;
  targetId: string;
  kind: ReactionKind;
  createdAt: Date;
}

export interface Report {
  id: string;
  reporterUserId: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  details: string | null;
  status: ReportStatus;
  appealNote: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ModerationAction {
  id: string;
  reportId: string | null;
  moderatorUserId: string;
  targetType: ReportTargetType;
  targetId: string;
  action: ModerationActionKind;
  reason: string;
  createdAt: Date;
}

export interface Notification {
  id: string;
  recipientUserId: string;
  actorUserId: string | null;
  kind: NotificationKind;
  targetType: string | null;
  targetId: string | null;
  message: string;
  readAt: Date | null;
  createdAt: Date;
}
