import type {
  Comment,
  ModerationAction,
  ModerationActionKind,
  Notification,
  NotificationKind,
  Post,
  PostKind,
  ProfileFollowUser,
  ProfileReviewItem,
  PublicProfileSummary,
  Reaction,
  ReactionKind,
  ReactionTargetType,
  Report,
  ReportReason,
  ReportStatus,
  ReportTargetType,
  Review,
} from "@cinebridge/domain";

export interface SocialRepository {
  // Relationships
  follow(followerId: string, followingId: string, now: Date): Promise<void>;
  unfollow(followerId: string, followingId: string): Promise<void>;
  isFollowing(followerId: string, followingId: string): Promise<boolean>;
  listFollowingIds(userId: string): Promise<string[]>;

  mute(muterId: string, mutedId: string, now: Date): Promise<void>;
  unmute(muterId: string, mutedId: string): Promise<void>;
  listMutedIds(userId: string): Promise<string[]>;

  block(blockerId: string, blockedId: string, now: Date): Promise<void>;
  unblock(blockerId: string, blockedId: string): Promise<void>;
  isBlockedEitherWay(userA: string, userB: string): Promise<boolean>;
  listBlockedUserIdsEitherWay(userId: string): Promise<string[]>;

  getPublicProfile(username: string, viewerUserId: string | null): Promise<PublicProfileSummary | null>;
  listFollowers?(
    targetUserId: string,
    viewerUserId: string | null,
    limit: number,
  ): Promise<ProfileFollowUser[]>;
  listFollowing?(
    targetUserId: string,
    viewerUserId: string | null,
    limit: number,
  ): Promise<ProfileFollowUser[]>;
  listMutualFollowers?(
    viewerUserId: string,
    targetUserId: string,
    limit: number,
  ): Promise<{ items: ProfileFollowUser[]; totalCount: number }>;
  listUserReviews?(userId: string, limit: number): Promise<ProfileReviewItem[]>;

  // Reviews & aggregate rating scores
  upsertReview(
    input: {
      userId: string;
      titleId: string;
      visitId: string | null;
      body: string;
      containsSpoilers: boolean;
      screeningContext: string | null;
    },
    now: Date,
  ): Promise<Review>;
  deleteReview(userId: string, titleId: string): Promise<boolean>;
  findReviewById(reviewId: string): Promise<Review | null>;
  listTitleReviews(params: {
    titleId: string;
    sort: "newest" | "helpful";
    excludedUserIds: string[];
    cursor?: string;
    limit: number;
  }): Promise<{ items: Review[]; nextCursor: string | null }>;
  listRatingScoresForTitle(titleId: string): Promise<number[]>;

  // Posts & Feed
  createPost(
    input: {
      authorId: string;
      kind: PostKind;
      titleId: string | null;
      collectionId: string | null;
      visitId: string | null;
      reviewId: string | null;
      body: string;
      containsSpoilers: boolean;
      pollOptions: string[] | null;
    },
    now: Date,
  ): Promise<Post>;
  findPostById(postId: string): Promise<Post | null>;
  deletePost(postId: string, authorId: string): Promise<boolean>;
  listFeedPosts(params: {
    viewerUserId: string | null;
    authorIds?: string[];
    titleId?: string;
    excludedAuthorIds: string[];
    cursor?: string;
    limit: number;
  }): Promise<{ items: Post[]; nextCursor: string | null }>;

  // Comments & Reactions
  createComment(
    input: {
      postId: string;
      authorId: string;
      parentCommentId: string | null;
      body: string;
      containsSpoilers: boolean;
    },
    now: Date,
  ): Promise<Comment>;
  listPostComments(params: {
    postId: string;
    excludedAuthorIds: string[];
    limit: number;
  }): Promise<Comment[]>;
  upsertReaction(
    input: {
      userId: string;
      targetType: ReactionTargetType;
      targetId: string;
      kind: ReactionKind;
    },
    now: Date,
  ): Promise<Reaction>;
  deleteReaction(input: {
    userId: string;
    targetType: ReactionTargetType;
    targetId: string;
    kind: ReactionKind;
  }): Promise<boolean>;

  // Reports & Moderation
  createReport(
    input: {
      reporterUserId: string;
      targetType: ReportTargetType;
      targetId: string;
      reason: ReportReason;
      details: string | null;
    },
    now: Date,
  ): Promise<Report>;
  findReportById(reportId: string): Promise<Report | null>;
  listModerationReports(statuses: ReportStatus[], limit: number): Promise<Report[]>;
  updateReportStatus(
    reportId: string,
    status: ReportStatus,
    appealNote?: string | null,
  ): Promise<Report>;
  applyContentModeration(params: {
    targetType: ReportTargetType;
    targetId: string;
    removed: boolean;
    reason: string;
  }): Promise<{ contentOwnerUserId: string | null }>;
  recordModerationAction(
    input: {
      reportId: string | null;
      moderatorUserId: string;
      targetType: ReportTargetType;
      targetId: string;
      action: ModerationActionKind;
      reason: string;
    },
    now: Date,
  ): Promise<ModerationAction>;

  // Notifications
  createNotification(
    input: {
      recipientUserId: string;
      actorUserId: string | null;
      kind: NotificationKind;
      targetType: string | null;
      targetId: string | null;
      message: string;
    },
    now: Date,
  ): Promise<Notification>;
  listNotifications(userId: string, limit: number): Promise<Notification[]>;
  markNotificationRead(userId: string, notificationId: string, readAt: Date): Promise<boolean>;
}
