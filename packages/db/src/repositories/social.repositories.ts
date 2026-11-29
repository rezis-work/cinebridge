import { inject, injectable } from "inversify";
import { Prisma, type PrismaClient } from "@prisma/client";
import type { SocialRepository } from "@cinebridge/application";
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
import { DB_TYPES } from "../client.js";

@injectable()
export class PrismaSocialRepository implements SocialRepository {
  constructor(@inject(DB_TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  async follow(followerId: string, followingId: string, _now: Date): Promise<void> {
    await this.prisma.follow.upsert({
      where: { followerId_followingId: { followerId, followingId } },
      update: {},
      create: { followerId, followingId },
    });
  }

  async unfollow(followerId: string, followingId: string): Promise<void> {
    await this.prisma.follow.deleteMany({ where: { followerId, followingId } });
  }

  async isFollowing(followerId: string, followingId: string): Promise<boolean> {
    const count = await this.prisma.follow.count({ where: { followerId, followingId } });
    return count > 0;
  }

  async listFollowingIds(userId: string): Promise<string[]> {
    const rows = await this.prisma.follow.findMany({
      where: { followerId: userId },
      select: { followingId: true },
    });
    return rows.map((r) => r.followingId);
  }

  async mute(muterId: string, mutedId: string, _now: Date): Promise<void> {
    await this.prisma.userMute.upsert({
      where: { muterId_mutedId: { muterId, mutedId } },
      update: {},
      create: { muterId, mutedId },
    });
  }

  async unmute(muterId: string, mutedId: string): Promise<void> {
    await this.prisma.userMute.deleteMany({ where: { muterId, mutedId } });
  }

  async listMutedIds(userId: string): Promise<string[]> {
    const rows = await this.prisma.userMute.findMany({
      where: { muterId: userId },
      select: { mutedId: true },
    });
    return rows.map((r) => r.mutedId);
  }

  async block(blockerId: string, blockedId: string, _now: Date): Promise<void> {
    await this.prisma.userBlock.upsert({
      where: { blockerId_blockedId: { blockerId, blockedId } },
      update: {},
      create: { blockerId, blockedId },
    });
  }

  async unblock(blockerId: string, blockedId: string): Promise<void> {
    await this.prisma.userBlock.deleteMany({ where: { blockerId, blockedId } });
  }

  async isBlockedEitherWay(userA: string, userB: string): Promise<boolean> {
    const count = await this.prisma.userBlock.count({
      where: {
        OR: [
          { blockerId: userA, blockedId: userB },
          { blockerId: userB, blockedId: userA },
        ],
      },
    });
    return count > 0;
  }

  async listBlockedUserIdsEitherWay(userId: string): Promise<string[]> {
    const rows = await this.prisma.userBlock.findMany({
      where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
      select: { blockerId: true, blockedId: true },
    });
    const set = new Set<string>();
    for (const r of rows) {
      if (r.blockerId !== userId) set.add(r.blockerId);
      if (r.blockedId !== userId) set.add(r.blockedId);
    }
    return [...set];
  }

  async getPublicProfile(
    username: string,
    viewerUserId: string | null,
  ): Promise<PublicProfileSummary | null> {
    const profile = await this.prisma.profile.findUnique({ where: { username } });
    if (!profile) return null;

    const [followersCount, followingCount, publicCollectionsCount, reviewsCount, watchedCount] =
      await Promise.all([
        this.prisma.follow.count({ where: { followingId: profile.userId } }),
        this.prisma.follow.count({ where: { followerId: profile.userId } }),
        this.prisma.collection.count({
          where: { ownerId: profile.userId, visibility: "PUBLIC", isArchived: false },
        }),
        this.prisma.review.count({ where: { userId: profile.userId, isRemoved: false } }),
        this.prisma.watchEntry.count({
          where: { userId: profile.userId, status: { in: ["WATCHED", "REWATCH"] } },
        }),
      ]);

    const [viewerFollows, viewerBlocked, viewerMuted] = viewerUserId
      ? await Promise.all([
          this.isFollowing(viewerUserId, profile.userId),
          this.prisma.userBlock
            .count({ where: { blockerId: viewerUserId, blockedId: profile.userId } })
            .then((c) => c > 0),
          this.prisma.userMute
            .count({ where: { muterId: viewerUserId, mutedId: profile.userId } })
            .then((c) => c > 0),
        ])
      : [false, false, false];

    return {
      userId: profile.userId,
      username: profile.username,
      displayName: profile.displayName,
      bio: profile.bio,
      avatarAssetKey: profile.avatarAssetKey,
      bannerAssetKey: profile.bannerAssetKey,
      accentTheme: profile.accentTheme,
      pinnedFavoriteTitleIds: profile.pinnedFavoriteTitleIds,
      showPassportPublicly: profile.showPassportPublicly,
      isPrivate: profile.isPrivate,
      joinedAt: profile.createdAt.toISOString(),
      followersCount,
      followingCount,
      publicCollectionsCount,
      reviewsCount,
      watchedCount,
      viewerFollows,
      viewerBlocked,
      viewerMuted,
    };
  }

  async listFollowers(
    targetUserId: string,
    viewerUserId: string | null,
    limit: number,
  ): Promise<ProfileFollowUser[]> {
    const rows = await this.prisma.follow.findMany({
      where: { followingId: targetUserId },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: { follower: { include: { profile: true } } },
    });
    const viewerFollowingSet = viewerUserId
      ? new Set(await this.listFollowingIds(viewerUserId))
      : new Set<string>();

    return rows
      .filter((r) => r.follower.profile && !r.follower.deletedAt)
      .map((r) => ({
        userId: r.followerId,
        username: r.follower.profile!.username,
        displayName: r.follower.profile!.displayName,
        bio: r.follower.profile!.bio,
        avatarAssetKey: r.follower.profile!.avatarAssetKey,
        viewerFollows: viewerFollowingSet.has(r.followerId),
      }));
  }

  async listFollowing(
    targetUserId: string,
    viewerUserId: string | null,
    limit: number,
  ): Promise<ProfileFollowUser[]> {
    const rows = await this.prisma.follow.findMany({
      where: { followerId: targetUserId },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: { following: { include: { profile: true } } },
    });
    const viewerFollowingSet = viewerUserId
      ? new Set(await this.listFollowingIds(viewerUserId))
      : new Set<string>();

    return rows
      .filter((r) => r.following.profile && !r.following.deletedAt)
      .map((r) => ({
        userId: r.followingId,
        username: r.following.profile!.username,
        displayName: r.following.profile!.displayName,
        bio: r.following.profile!.bio,
        avatarAssetKey: r.following.profile!.avatarAssetKey,
        viewerFollows: viewerFollowingSet.has(r.followingId),
      }));
  }

  async listMutualFollowers(
    viewerUserId: string,
    targetUserId: string,
    limit: number,
  ): Promise<{ items: ProfileFollowUser[]; totalCount: number }> {
    const viewerFollowing = await this.listFollowingIds(viewerUserId);
    if (viewerFollowing.length === 0) return { items: [], totalCount: 0 };

    const where = {
      followingId: targetUserId,
      followerId: { in: viewerFollowing },
    };
    const [totalCount, rows] = await Promise.all([
      this.prisma.follow.count({ where }),
      this.prisma.follow.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: limit,
        include: { follower: { include: { profile: true } } },
      }),
    ]);

    return {
      totalCount,
      items: rows
        .filter((r) => r.follower.profile && !r.follower.deletedAt)
        .map((r) => ({
          userId: r.followerId,
          username: r.follower.profile!.username,
          displayName: r.follower.profile!.displayName,
          bio: r.follower.profile!.bio,
          avatarAssetKey: r.follower.profile!.avatarAssetKey,
          viewerFollows: true,
        })),
    };
  }

  async listUserReviews(userId: string, limit: number): Promise<ProfileReviewItem[]> {
    const rows = await this.prisma.review.findMany({
      where: { userId, isRemoved: false },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        title: {
          include: { mediaAssets: { where: { kind: "POSTER" }, take: 1 } },
        },
      },
    });
    if (rows.length === 0) return [];
    const ratings = await this.prisma.rating.findMany({
      where: { userId, titleId: { in: rows.map((r) => r.titleId) } },
      select: { titleId: true, score: true },
    });
    const ratingMap = new Map(ratings.map((r) => [r.titleId, Number(r.score)]));

    return rows.map((r) => ({
      id: r.id,
      titleId: r.titleId,
      titleName: r.title.canonicalTitle,
      titleYear: r.title.releaseYear,
      posterUrl: r.title.mediaAssets[0]?.sourceUrl ?? null,
      body: r.body,
      containsSpoilers: r.containsSpoilers,
      screeningContext: r.screeningContext,
      authorRating: ratingMap.get(r.titleId) ?? null,
      helpfulCount: r.helpfulCount,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async upsertReview(
    input: {
      userId: string;
      titleId: string;
      visitId: string | null;
      body: string;
      containsSpoilers: boolean;
      screeningContext: string | null;
    },
    _now: Date,
  ): Promise<Review> {
    const row = await this.prisma.review.upsert({
      where: { userId_titleId: { userId: input.userId, titleId: input.titleId } },
      update: {
        body: input.body,
        containsSpoilers: input.containsSpoilers,
        screeningContext: input.screeningContext,
        visitId: input.visitId,
      },
      create: input,
      include: { user: { include: { profile: true } } },
    });

    const rating = await this.prisma.rating.findUnique({
      where: { userId_titleId: { userId: input.userId, titleId: input.titleId } },
      select: { score: true },
    });

    return {
      ...row,
      author: row.user.profile
        ? {
            userId: row.userId,
            username: row.user.profile.username,
            displayName: row.user.profile.displayName,
          }
        : undefined,
      authorRating: rating?.score ?? null,
    };
  }

  async deleteReview(userId: string, titleId: string): Promise<boolean> {
    const res = await this.prisma.review.deleteMany({ where: { userId, titleId } });
    return res.count > 0;
  }

  async findReviewById(reviewId: string): Promise<Review | null> {
    return this.prisma.review.findUnique({ where: { id: reviewId } });
  }

  async listTitleReviews(params: {
    titleId: string;
    sort: "newest" | "helpful";
    excludedUserIds: string[];
    cursor?: string;
    limit: number;
  }): Promise<{ items: Review[]; nextCursor: string | null }> {
    const offset = params.cursor ? Math.max(0, Number.parseInt(params.cursor, 10) || 0) : 0;
    const rows = await this.prisma.review.findMany({
      where: {
        titleId: params.titleId,
        isRemoved: false,
        ...(params.excludedUserIds.length > 0
          ? { userId: { notIn: params.excludedUserIds } }
          : {}),
      },
      include: { user: { include: { profile: true } } },
      orderBy:
        params.sort === "helpful"
          ? [{ helpfulCount: "desc" }, { createdAt: "desc" }]
          : [{ createdAt: "desc" }],
      skip: offset,
      take: params.limit + 1,
    });

    const hasMore = rows.length > params.limit;
    const page = rows.slice(0, params.limit);
    const authorIds = page.map((r) => r.userId);
    const ratings =
      authorIds.length > 0
        ? await this.prisma.rating.findMany({
            where: { titleId: params.titleId, userId: { in: authorIds } },
            select: { userId: true, score: true },
          })
        : [];
    const ratingMap = new Map(ratings.map((r) => [r.userId, r.score]));

    return {
      items: page.map((row) => ({
        ...row,
        author: row.user.profile
          ? {
              userId: row.userId,
              username: row.user.profile.username,
              displayName: row.user.profile.displayName,
            }
          : undefined,
        authorRating: ratingMap.get(row.userId) ?? null,
      })),
      nextCursor: hasMore ? String(offset + params.limit) : null,
    };
  }

  async listRatingScoresForTitle(titleId: string): Promise<number[]> {
    const rows = await this.prisma.rating.findMany({
      where: { titleId },
      select: { score: true },
    });
    return rows.map((r) => r.score);
  }

  async createPost(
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
    _now: Date,
  ): Promise<Post> {
    const row = await this.prisma.post.create({
      data: {
        ...input,
        pollOptions: input.pollOptions
          ? (input.pollOptions as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      },
      include: {
        author: { include: { profile: true } },
        title: { include: { mediaAssets: { where: { kind: "POSTER" }, take: 1 } } },
      },
    });

    return {
      ...row,
      pollOptions: (row.pollOptions as string[] | null) ?? null,
      author: row.author.profile
        ? {
            userId: row.authorId,
            username: row.author.profile.username,
            displayName: row.author.profile.displayName,
          }
        : undefined,
      title: row.title
        ? {
            id: row.title.id,
            canonicalTitle: row.title.canonicalTitle,
            releaseYear: row.title.releaseYear,
            posterUrl: row.title.mediaAssets[0]?.sourceUrl ?? null,
          }
        : null,
      likesCount: 0,
      commentsCount: 0,
      viewerLiked: false,
      viewerBookmarked: false,
    };
  }

  async findPostById(postId: string): Promise<Post | null> {
    const row = await this.prisma.post.findUnique({ where: { id: postId } });
    if (!row) return null;
    return { ...row, pollOptions: (row.pollOptions as string[] | null) ?? null };
  }

  async deletePost(postId: string, authorId: string): Promise<boolean> {
    const res = await this.prisma.post.deleteMany({ where: { id: postId, authorId } });
    return res.count > 0;
  }

  async listFeedPosts(params: {
    viewerUserId: string | null;
    authorIds?: string[];
    titleId?: string;
    excludedAuthorIds: string[];
    cursor?: string;
    limit: number;
  }): Promise<{ items: Post[]; nextCursor: string | null }> {
    const offset = params.cursor ? Math.max(0, Number.parseInt(params.cursor, 10) || 0) : 0;
    const rows = await this.prisma.post.findMany({
      where: {
        isRemoved: false,
        ...(params.titleId ? { titleId: params.titleId } : {}),
        ...(params.authorIds ? { authorId: { in: params.authorIds } } : {}),
        ...(params.excludedAuthorIds.length > 0
          ? { authorId: { notIn: params.excludedAuthorIds } }
          : {}),
      },
      include: {
        author: { include: { profile: true } },
        title: { include: { mediaAssets: { where: { kind: "POSTER" }, take: 1 } } },
        _count: { select: { comments: { where: { isRemoved: false } } } },
      },
      orderBy: [{ createdAt: "desc" }],
      skip: offset,
      take: params.limit + 1,
    });

    const hasMore = rows.length > params.limit;
    const page = rows.slice(0, params.limit);
    const postIds = page.map((p) => p.id);

    const reactions =
      postIds.length > 0
        ? await this.prisma.reaction.findMany({
            where: { targetType: "POST", targetId: { in: postIds } },
          })
        : [];

    const likesByPost = new Map<string, number>();
    const viewerLikes = new Set<string>();
    const viewerBookmarks = new Set<string>();

    for (const r of reactions) {
      if (r.kind === "LIKE") {
        likesByPost.set(r.targetId, (likesByPost.get(r.targetId) ?? 0) + 1);
        if (params.viewerUserId && r.userId === params.viewerUserId) viewerLikes.add(r.targetId);
      } else if (r.kind === "BOOKMARK" && params.viewerUserId && r.userId === params.viewerUserId) {
        viewerBookmarks.add(r.targetId);
      }
    }

    return {
      items: page.map((row) => ({
        ...row,
        pollOptions: (row.pollOptions as string[] | null) ?? null,
        author: row.author.profile
          ? {
              userId: row.authorId,
              username: row.author.profile.username,
              displayName: row.author.profile.displayName,
            }
          : undefined,
        title: row.title
          ? {
              id: row.title.id,
              canonicalTitle: row.title.canonicalTitle,
              releaseYear: row.title.releaseYear,
              posterUrl: row.title.mediaAssets[0]?.sourceUrl ?? null,
            }
          : null,
        likesCount: likesByPost.get(row.id) ?? 0,
        commentsCount: row._count.comments,
        viewerLiked: viewerLikes.has(row.id),
        viewerBookmarked: viewerBookmarks.has(row.id),
      })),
      nextCursor: hasMore ? String(offset + params.limit) : null,
    };
  }

  async createComment(
    input: {
      postId: string;
      authorId: string;
      parentCommentId: string | null;
      body: string;
      containsSpoilers: boolean;
    },
    _now: Date,
  ): Promise<Comment> {
    const row = await this.prisma.comment.create({
      data: input,
      include: { author: { include: { profile: true } } },
    });
    return {
      ...row,
      author: row.author.profile
        ? {
            userId: row.authorId,
            username: row.author.profile.username,
            displayName: row.author.profile.displayName,
          }
        : undefined,
    };
  }

  async listPostComments(params: {
    postId: string;
    excludedAuthorIds: string[];
    limit: number;
  }): Promise<Comment[]> {
    const rows = await this.prisma.comment.findMany({
      where: {
        postId: params.postId,
        isRemoved: false,
        ...(params.excludedAuthorIds.length > 0
          ? { authorId: { notIn: params.excludedAuthorIds } }
          : {}),
      },
      include: { author: { include: { profile: true } } },
      orderBy: { createdAt: "asc" },
      take: params.limit,
    });
    return rows.map((row) => ({
      ...row,
      author: row.author.profile
        ? {
            userId: row.authorId,
            username: row.author.profile.username,
            displayName: row.author.profile.displayName,
          }
        : undefined,
    }));
  }

  async upsertReaction(
    input: {
      userId: string;
      targetType: ReactionTargetType;
      targetId: string;
      kind: ReactionKind;
    },
    _now: Date,
  ): Promise<Reaction> {
    const reaction = await this.prisma.reaction.upsert({
      where: {
        userId_targetType_targetId_kind: {
          userId: input.userId,
          targetType: input.targetType,
          targetId: input.targetId,
          kind: input.kind,
        },
      },
      update: {},
      create: input,
    });

    if (input.targetType === "REVIEW" && input.kind === "HELPFUL") {
      const count = await this.prisma.reaction.count({
        where: { targetType: "REVIEW", targetId: input.targetId, kind: "HELPFUL" },
      });
      await this.prisma.review.update({
        where: { id: input.targetId },
        data: { helpfulCount: count },
      });
    }
    return reaction;
  }

  async deleteReaction(input: {
    userId: string;
    targetType: ReactionTargetType;
    targetId: string;
    kind: ReactionKind;
  }): Promise<boolean> {
    const res = await this.prisma.reaction.deleteMany({ where: input });
    if (res.count > 0 && input.targetType === "REVIEW" && input.kind === "HELPFUL") {
      const count = await this.prisma.reaction.count({
        where: { targetType: "REVIEW", targetId: input.targetId, kind: "HELPFUL" },
      });
      await this.prisma.review.update({
        where: { id: input.targetId },
        data: { helpfulCount: count },
      });
    }
    return res.count > 0;
  }

  async createReport(
    input: {
      reporterUserId: string;
      targetType: ReportTargetType;
      targetId: string;
      reason: ReportReason;
      details: string | null;
    },
    _now: Date,
  ): Promise<Report> {
    return this.prisma.report.create({ data: input });
  }

  async findReportById(reportId: string): Promise<Report | null> {
    return this.prisma.report.findUnique({ where: { id: reportId } });
  }

  async listModerationReports(statuses: ReportStatus[], limit: number): Promise<Report[]> {
    return this.prisma.report.findMany({
      where: { status: { in: statuses } },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
  }

  async updateReportStatus(
    reportId: string,
    status: ReportStatus,
    appealNote?: string | null,
  ): Promise<Report> {
    return this.prisma.report.update({
      where: { id: reportId },
      data: {
        status,
        ...(appealNote !== undefined ? { appealNote } : {}),
      },
    });
  }

  async applyContentModeration(params: {
    targetType: ReportTargetType;
    targetId: string;
    removed: boolean;
    reason: string;
  }): Promise<{ contentOwnerUserId: string | null }> {
    if (params.targetType === "POST") {
      const row = await this.prisma.post.update({
        where: { id: params.targetId },
        data: { isRemoved: params.removed },
        select: { authorId: true },
      });
      return { contentOwnerUserId: row.authorId };
    }
    if (params.targetType === "REVIEW") {
      const row = await this.prisma.review.update({
        where: { id: params.targetId },
        data: { isRemoved: params.removed, removedReason: params.removed ? params.reason : null },
        select: { userId: true },
      });
      return { contentOwnerUserId: row.userId };
    }
    if (params.targetType === "COMMENT") {
      const row = await this.prisma.comment.update({
        where: { id: params.targetId },
        data: { isRemoved: params.removed },
        select: { authorId: true },
      });
      return { contentOwnerUserId: row.authorId };
    }
    return { contentOwnerUserId: null };
  }

  async recordModerationAction(
    input: {
      reportId: string | null;
      moderatorUserId: string;
      targetType: ReportTargetType;
      targetId: string;
      action: ModerationActionKind;
      reason: string;
    },
    _now: Date,
  ): Promise<ModerationAction> {
    return this.prisma.moderationAction.create({ data: input });
  }

  async createNotification(
    input: {
      recipientUserId: string;
      actorUserId: string | null;
      kind: NotificationKind;
      targetType: string | null;
      targetId: string | null;
      message: string;
    },
    _now: Date,
  ): Promise<Notification> {
    return this.prisma.$transaction(async (tx) => {
      const notif = await tx.notification.create({ data: input });
      await tx.outboxEvent.create({
        data: {
          aggregateType: "Notification",
          aggregateId: notif.id,
          eventType: "social.notification.created",
          payload: {
            recipientUserId: notif.recipientUserId,
            kind: notif.kind,
            message: notif.message,
          },
        },
      });
      return notif;
    });
  }

  async listNotifications(userId: string, limit: number): Promise<Notification[]> {
    return this.prisma.notification.findMany({
      where: { recipientUserId: userId },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
  }

  async markNotificationRead(
    userId: string,
    notificationId: string,
    readAt: Date,
  ): Promise<boolean> {
    const res = await this.prisma.notification.updateMany({
      where: { id: notificationId, recipientUserId: userId },
      data: { readAt },
    });
    return res.count > 0;
  }
}
