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
  isPrivate: boolean;
  followersCount: number;
  followingCount: number;
  publicCollectionsCount: number;
  reviewsCount: number;
  viewerFollows: boolean;
  viewerBlocked: boolean;
  viewerMuted: boolean;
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
