import { inject, injectable } from "inversify";
import {
  assertAdminMfaPolicy,
  assertHasRole,
  assertNotBlocked,
  computePlatformAggregateRating,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  type AuthenticatedPrincipal,
  type Comment,
  type ModerationAction,
  type ModerationActionKind,
  type Notification,
  type PlatformAggregateRating,
  type Post,
  type PostKind,
  type PublicProfileSummary,
  type ReactionKind,
  type ReactionTargetType,
  type Report,
  type ReportReason,
  type ReportTargetType,
  type Review,
} from "@cinebridge/domain";
import { TYPES } from "../tokens.js";
import type { CatalogRepository } from "../ports/catalog.js";
import type { DiaryRepository } from "../ports/diary.js";
import type { CollectionRepository } from "../ports/library.js";
import type { AuditEventRepository, UserRepository } from "../ports/repositories.js";
import type { AuthConfig, Clock } from "../ports/services.js";
import type { SocialRepository } from "../ports/social.js";

@injectable()
export class SocialUseCase {
  constructor(
    @inject(TYPES.SocialRepository) private readonly socialRepo: SocialRepository,
    @inject(TYPES.UserRepository) private readonly userRepo: UserRepository,
    @inject(TYPES.CatalogRepository) private readonly catalogRepo: CatalogRepository,
    @inject(TYPES.CollectionRepository) private readonly collectionRepo: CollectionRepository,
    @inject(TYPES.DiaryRepository) private readonly diaryRepo: DiaryRepository,
    @inject(TYPES.Clock) private readonly clock: Clock,
  ) {}

  async getPublicProfile(
    username: string,
    viewer: AuthenticatedPrincipal | null,
  ): Promise<PublicProfileSummary> {
    const profile = await this.socialRepo.getPublicProfile(
      username.trim().toLowerCase(),
      viewer?.userId ?? null,
    );
    if (!profile) {
      throw new NotFoundError("Profile", username);
    }
    if (viewer && viewer.userId !== profile.userId) {
      const blocked = await this.socialRepo.isBlockedEitherWay(viewer.userId, profile.userId);
      if (blocked) {
        throw new NotFoundError("Profile", username);
      }
    }
    return profile;
  }

  async followUser(principal: AuthenticatedPrincipal, targetUserId: string): Promise<void> {
    if (principal.userId === targetUserId) {
      throw new ConflictError("You cannot follow yourself");
    }
    const target = await this.userRepo.findAccountById(targetUserId);
    if (!target || target.user.deletedAt) {
      throw new NotFoundError("User", targetUserId);
    }

    const blocked = await this.socialRepo.isBlockedEitherWay(principal.userId, targetUserId);
    assertNotBlocked(blocked);

    const now = this.clock.now();
    await this.socialRepo.follow(principal.userId, targetUserId, now);

    const actor = await this.userRepo.findAccountById(principal.userId);
    await this.socialRepo.createNotification(
      {
        recipientUserId: targetUserId,
        actorUserId: principal.userId,
        kind: "NEW_FOLLOWER",
        targetType: "USER",
        targetId: principal.userId,
        message: `@${actor?.profile.username ?? "someone"} started following you`,
      },
      now,
    );
  }

  async unfollowUser(principal: AuthenticatedPrincipal, targetUserId: string): Promise<void> {
    await this.socialRepo.unfollow(principal.userId, targetUserId);
  }

  async muteUser(principal: AuthenticatedPrincipal, targetUserId: string): Promise<void> {
    if (principal.userId === targetUserId) {
      throw new ConflictError("You cannot mute yourself");
    }
    await this.socialRepo.mute(principal.userId, targetUserId, this.clock.now());
  }

  async unmuteUser(principal: AuthenticatedPrincipal, targetUserId: string): Promise<void> {
    await this.socialRepo.unmute(principal.userId, targetUserId);
  }

  async blockUser(principal: AuthenticatedPrincipal, targetUserId: string): Promise<void> {
    if (principal.userId === targetUserId) {
      throw new ConflictError("You cannot block yourself");
    }
    const now = this.clock.now();
    await this.socialRepo.block(principal.userId, targetUserId, now);
    // Automatically sever mutual follows
    await Promise.all([
      this.socialRepo.unfollow(principal.userId, targetUserId),
      this.socialRepo.unfollow(targetUserId, principal.userId),
    ]);
  }

  async unblockUser(principal: AuthenticatedPrincipal, targetUserId: string): Promise<void> {
    await this.socialRepo.unblock(principal.userId, targetUserId);
  }

  // ========================================================
  // Reviews & Platform Aggregate Ratings
  // ========================================================

  async upsertReview(
    principal: AuthenticatedPrincipal,
    titleId: string,
    input: {
      body: string;
      containsSpoilers: boolean;
      screeningContext?: string | null;
      visitId?: string | null;
    },
  ): Promise<Review> {
    const title = await this.catalogRepo.getTitleDetailById(titleId);
    if (!title || title.isTombstoned) {
      throw new NotFoundError("Title", titleId);
    }

    if (input.visitId) {
      const visit = await this.diaryRepo.getVisitDetail(input.visitId);
      if (!visit || visit.userId !== principal.userId) {
        throw new ForbiddenError("You can only link your own cinema visit to a review");
      }
    }

    return this.socialRepo.upsertReview(
      {
        userId: principal.userId,
        titleId,
        visitId: input.visitId ?? null,
        body: input.body.trim(),
        containsSpoilers: input.containsSpoilers,
        screeningContext: input.screeningContext ?? null,
      },
      this.clock.now(),
    );
  }

  async deleteReview(principal: AuthenticatedPrincipal, titleId: string): Promise<void> {
    const deleted = await this.socialRepo.deleteReview(principal.userId, titleId);
    if (!deleted) throw new NotFoundError("Review", titleId);
  }

  async listTitleReviews(
    titleId: string,
    params: { sort: "newest" | "helpful"; cursor?: string; limit: number },
    viewer: AuthenticatedPrincipal | null,
  ): Promise<{
    items: Review[];
    nextCursor: string | null;
    platformAggregate: PlatformAggregateRating;
  }> {
    const excludedUserIds = viewer
      ? [
          ...(await this.socialRepo.listBlockedUserIdsEitherWay(viewer.userId)),
          ...(await this.socialRepo.listMutedIds(viewer.userId)),
        ]
      : [];

    const [page, scores] = await Promise.all([
      this.socialRepo.listTitleReviews({
        titleId,
        sort: params.sort,
        excludedUserIds: [...new Set(excludedUserIds)],
        cursor: params.cursor,
        limit: params.limit,
      }),
      this.socialRepo.listRatingScoresForTitle(titleId),
    ]);

    return {
      items: page.items,
      nextCursor: page.nextCursor,
      platformAggregate: computePlatformAggregateRating(titleId, scores),
    };
  }

  // ========================================================
  // Feed, Posts, Comments & Reactions
  // ========================================================

  async createPost(
    principal: AuthenticatedPrincipal,
    input: {
      kind: PostKind;
      titleId?: string | null;
      collectionId?: string | null;
      visitId?: string | null;
      reviewId?: string | null;
      body: string;
      containsSpoilers: boolean;
      pollOptions?: string[] | null;
    },
  ): Promise<Post> {
    if (input.kind === "VISIT_CARD") {
      if (!input.visitId) {
        throw new ValidationError("visitId is required for VISIT_CARD posts");
      }
      const visit = await this.diaryRepo.getVisitDetail(input.visitId);
      if (!visit || visit.userId !== principal.userId) {
        throw new ForbiddenError("You can only share your own cinema visit");
      }
      if (visit.visibility === "PRIVATE") {
        throw new ForbiddenError(
          "Change visit visibility from PRIVATE before posting a visit card to the feed",
          "PRIVATE_VISIT_POST_BLOCKED",
        );
      }
    }

    if (input.kind === "COLLECTION") {
      if (!input.collectionId) {
        throw new ValidationError("collectionId is required for COLLECTION posts");
      }
      const col = await this.collectionRepo.findById(input.collectionId);
      if (!col || col.visibility !== "PUBLIC") {
        throw new ForbiddenError(
          "Only PUBLIC collections can be posted to the community feed",
          "PRIVATE_COLLECTION_POST_BLOCKED",
        );
      }
    }

    if (input.kind === "POLL" && (!input.pollOptions || input.pollOptions.length < 2)) {
      throw new ValidationError("POLL posts require at least 2 pollOptions");
    }

    return this.socialRepo.createPost(
      {
        authorId: principal.userId,
        kind: input.kind,
        titleId: input.titleId ?? null,
        collectionId: input.collectionId ?? null,
        visitId: input.visitId ?? null,
        reviewId: input.reviewId ?? null,
        body: input.body.trim(),
        containsSpoilers: input.containsSpoilers,
        pollOptions: input.pollOptions ?? null,
      },
      this.clock.now(),
    );
  }

  async deletePost(principal: AuthenticatedPrincipal, postId: string): Promise<void> {
    const ok = await this.socialRepo.deletePost(postId, principal.userId);
    if (!ok) throw new NotFoundError("Post", postId);
  }

  async getFeed(
    viewer: AuthenticatedPrincipal | null,
    params: { scope: "following" | "discovery"; titleId?: string; cursor?: string; limit: number },
  ): Promise<{ items: Post[]; nextCursor: string | null }> {
    let excludedAuthorIds: string[] = [];
    let authorIds: string[] | undefined;

    if (viewer) {
      const [blocked, muted] = await Promise.all([
        this.socialRepo.listBlockedUserIdsEitherWay(viewer.userId),
        this.socialRepo.listMutedIds(viewer.userId),
      ]);
      excludedAuthorIds = [...new Set([...blocked, ...muted])];

      if (params.scope === "following") {
        const following = await this.socialRepo.listFollowingIds(viewer.userId);
        authorIds = [...new Set([...following, viewer.userId])];
      }
    } else if (params.scope === "following") {
      return { items: [], nextCursor: null };
    }

    return this.socialRepo.listFeedPosts({
      viewerUserId: viewer?.userId ?? null,
      authorIds,
      titleId: params.titleId,
      excludedAuthorIds,
      cursor: params.cursor,
      limit: params.limit,
    });
  }

  async addComment(
    principal: AuthenticatedPrincipal,
    postId: string,
    input: { body: string; parentCommentId?: string | null; containsSpoilers: boolean },
  ): Promise<Comment> {
    const post = await this.socialRepo.findPostById(postId);
    if (!post || post.isRemoved) throw new NotFoundError("Post", postId);

    const blocked = await this.socialRepo.isBlockedEitherWay(principal.userId, post.authorId);
    assertNotBlocked(blocked);

    const now = this.clock.now();
    const comment = await this.socialRepo.createComment(
      {
        postId,
        authorId: principal.userId,
        parentCommentId: input.parentCommentId ?? null,
        body: input.body.trim(),
        containsSpoilers: input.containsSpoilers,
      },
      now,
    );

    if (post.authorId !== principal.userId) {
      const actor = await this.userRepo.findAccountById(principal.userId);
      await this.socialRepo.createNotification(
        {
          recipientUserId: post.authorId,
          actorUserId: principal.userId,
          kind: "POST_COMMENT",
          targetType: "POST",
          targetId: postId,
          message: `@${actor?.profile.username ?? "someone"} commented on your post`,
        },
        now,
      );
    }

    return comment;
  }

  async listPostComments(
    postId: string,
    viewer: AuthenticatedPrincipal | null,
    limit = 50,
  ): Promise<Comment[]> {
    const post = await this.socialRepo.findPostById(postId);
    if (!post || post.isRemoved) throw new NotFoundError("Post", postId);

    const excludedAuthorIds = viewer
      ? await this.socialRepo.listBlockedUserIdsEitherWay(viewer.userId)
      : [];

    return this.socialRepo.listPostComments({ postId, excludedAuthorIds, limit });
  }

  async addReaction(
    principal: AuthenticatedPrincipal,
    input: { targetType: ReactionTargetType; targetId: string; kind: ReactionKind },
  ) {
    if (input.targetType === "POST") {
      const post = await this.socialRepo.findPostById(input.targetId);
      if (!post || post.isRemoved) throw new NotFoundError("Post", input.targetId);
      const blocked = await this.socialRepo.isBlockedEitherWay(principal.userId, post.authorId);
      assertNotBlocked(blocked);
    } else if (input.targetType === "REVIEW") {
      const review = await this.socialRepo.findReviewById(input.targetId);
      if (!review || review.isRemoved) throw new NotFoundError("Review", input.targetId);
      const blocked = await this.socialRepo.isBlockedEitherWay(principal.userId, review.userId);
      assertNotBlocked(blocked);
    }

    return this.socialRepo.upsertReaction(
      {
        userId: principal.userId,
        targetType: input.targetType,
        targetId: input.targetId,
        kind: input.kind,
      },
      this.clock.now(),
    );
  }

  async removeReaction(
    principal: AuthenticatedPrincipal,
    input: { targetType: ReactionTargetType; targetId: string; kind: ReactionKind },
  ): Promise<void> {
    await this.socialRepo.deleteReaction({
      userId: principal.userId,
      targetType: input.targetType,
      targetId: input.targetId,
      kind: input.kind,
    });
  }

  // ========================================================
  // Notifications
  // ========================================================

  async listNotifications(principal: AuthenticatedPrincipal, limit = 30): Promise<Notification[]> {
    return this.socialRepo.listNotifications(principal.userId, limit);
  }

  async markNotificationRead(
    principal: AuthenticatedPrincipal,
    notificationId: string,
  ): Promise<void> {
    const ok = await this.socialRepo.markNotificationRead(
      principal.userId,
      notificationId,
      this.clock.now(),
    );
    if (!ok) throw new NotFoundError("Notification", notificationId);
  }
}

@injectable()
export class ModerationUseCase {
  constructor(
    @inject(TYPES.SocialRepository) private readonly socialRepo: SocialRepository,
    @inject(TYPES.AuditEventRepository) private readonly auditEvents: AuditEventRepository,
    @inject(TYPES.AuthConfig) private readonly authConfig: AuthConfig,
    @inject(TYPES.Clock) private readonly clock: Clock,
  ) {}

  async fileReport(
    principal: AuthenticatedPrincipal,
    input: {
      targetType: ReportTargetType;
      targetId: string;
      reason: ReportReason;
      details?: string | null;
    },
    requestId: string | null,
  ): Promise<Report> {
    const report = await this.socialRepo.createReport(
      {
        reporterUserId: principal.userId,
        targetType: input.targetType,
        targetId: input.targetId,
        reason: input.reason,
        details: input.details ?? null,
      },
      this.clock.now(),
    );

    await this.auditEvents.record({
      actorUserId: principal.userId,
      action: "moderation.report_filed",
      targetType: input.targetType,
      targetId: input.targetId,
      requestId,
      metadata: { reportId: report.id, reason: input.reason },
    });
    return report;
  }

  async appealReport(
    principal: AuthenticatedPrincipal,
    reportId: string,
    appealNote: string,
    requestId: string | null,
  ): Promise<Report> {
    const existing = await this.socialRepo.findReportById(reportId);
    if (!existing) throw new NotFoundError("Report", reportId);
    if (existing.status !== "RESOLVED_REMOVED") {
      throw new ValidationError("Only reports resulting in content removal can be appealed");
    }

    const updated = await this.socialRepo.updateReportStatus(reportId, "APPEALED", appealNote);
    await this.auditEvents.record({
      actorUserId: principal.userId,
      action: "moderation.report_appealed",
      targetType: "Report",
      targetId: reportId,
      requestId,
    });
    return updated;
  }

  async listQueue(principal: AuthenticatedPrincipal, limit = 50): Promise<Report[]> {
    assertHasRole(principal, ["MODERATOR", "ADMIN"]);
    assertAdminMfaPolicy(principal, this.authConfig.requireAdminMfa);
    return this.socialRepo.listModerationReports(["OPEN", "UNDER_REVIEW", "APPEALED"], limit);
  }

  async resolveReport(
    principal: AuthenticatedPrincipal,
    reportId: string,
    input: { action: ModerationActionKind; reason: string },
    requestId: string | null,
  ): Promise<{ report: Report; moderationAction: ModerationAction }> {
    assertHasRole(principal, ["MODERATOR", "ADMIN"]);
    assertAdminMfaPolicy(principal, this.authConfig.requireAdminMfa);

    const existing = await this.socialRepo.findReportById(reportId);
    if (!existing) throw new NotFoundError("Report", reportId);

    const now = this.clock.now();
    let contentOwnerUserId: string | null = null;
    let nextStatus: Report["status"] = "RESOLVED_DISMISSED";

    if (input.action === "REMOVE_CONTENT") {
      nextStatus = "RESOLVED_REMOVED";
      const applied = await this.socialRepo.applyContentModeration({
        targetType: existing.targetType,
        targetId: existing.targetId,
        removed: true,
        reason: input.reason,
      });
      contentOwnerUserId = applied.contentOwnerUserId;
    } else if (input.action === "RESTORE_CONTENT") {
      nextStatus = "RESOLVED_DISMISSED";
      const applied = await this.socialRepo.applyContentModeration({
        targetType: existing.targetType,
        targetId: existing.targetId,
        removed: false,
        reason: input.reason,
      });
      contentOwnerUserId = applied.contentOwnerUserId;
    }

    const [report, moderationAction] = await Promise.all([
      this.socialRepo.updateReportStatus(reportId, nextStatus),
      this.socialRepo.recordModerationAction(
        {
          reportId,
          moderatorUserId: principal.userId,
          targetType: existing.targetType,
          targetId: existing.targetId,
          action: input.action,
          reason: input.reason,
        },
        now,
      ),
    ]);

    if (contentOwnerUserId) {
      await this.socialRepo.createNotification(
        {
          recipientUserId: contentOwnerUserId,
          actorUserId: null,
          kind: "MODERATION_UPDATE",
          targetType: existing.targetType,
          targetId: existing.targetId,
          message:
            input.action === "REMOVE_CONTENT"
              ? `Your ${existing.targetType.toLowerCase()} was removed by moderation: ${input.reason}`
              : `Moderation decision updated for your ${existing.targetType.toLowerCase()}`,
        },
        now,
      );
    }

    await this.auditEvents.record({
      actorUserId: principal.userId,
      action: "moderation.report_resolved",
      targetType: "Report",
      targetId: reportId,
      requestId,
      metadata: {
        moderationAction: input.action,
        targetType: existing.targetType,
        targetId: existing.targetId,
      },
    });

    return { report, moderationAction };
  }
}
