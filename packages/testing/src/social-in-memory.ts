import { randomUUID } from "node:crypto";
import { injectable } from "inversify";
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
import type { InMemoryCatalogRepository } from "./catalog-in-memory.js";
import type { InMemoryUserRepository } from "./in-memory.js";
import type {
  InMemoryCollectionRepository,
  InMemoryPersonalLibraryRepository,
} from "./library-in-memory.js";

@injectable()
export class InMemorySocialRepository implements SocialRepository {
  public readonly follows = new Set<string>(); // `${followerId}:${followingId}`
  public readonly mutes = new Set<string>(); // `${muterId}:${mutedId}`
  public readonly blocks = new Set<string>(); // `${blockerId}:${blockedId}`
  public readonly reviews = new Map<string, Review>();
  public readonly posts = new Map<string, Post>();
  public readonly comments = new Map<string, Comment[]>();
  public readonly reactions = new Map<string, Reaction>();
  public readonly reports = new Map<string, Report>();
  public readonly moderationActions: ModerationAction[] = [];
  public readonly notifications: Notification[] = [];

  constructor(
    private readonly userRepo: InMemoryUserRepository,
    private readonly catalogRepo: InMemoryCatalogRepository,
    private readonly libraryRepo: InMemoryPersonalLibraryRepository,
    private readonly collectionRepo: InMemoryCollectionRepository,
  ) {}

  async follow(followerId: string, followingId: string): Promise<void> {
    this.follows.add(`${followerId}:${followingId}`);
  }
  async unfollow(followerId: string, followingId: string): Promise<void> {
    this.follows.delete(`${followerId}:${followingId}`);
  }
  async isFollowing(followerId: string, followingId: string): Promise<boolean> {
    return this.follows.has(`${followerId}:${followingId}`);
  }
  async listFollowingIds(userId: string): Promise<string[]> {
    const out: string[] = [];
    for (const pair of this.follows) {
      const [a, b] = pair.split(":");
      if (a === userId && b) out.push(b);
    }
    return out;
  }

  async mute(muterId: string, mutedId: string): Promise<void> {
    this.mutes.add(`${muterId}:${mutedId}`);
  }
  async unmute(muterId: string, mutedId: string): Promise<void> {
    this.mutes.delete(`${muterId}:${mutedId}`);
  }
  async listMutedIds(userId: string): Promise<string[]> {
    const out: string[] = [];
    for (const pair of this.mutes) {
      const [a, b] = pair.split(":");
      if (a === userId && b) out.push(b);
    }
    return out;
  }

  async block(blockerId: string, blockedId: string): Promise<void> {
    this.blocks.add(`${blockerId}:${blockedId}`);
  }
  async unblock(blockerId: string, blockedId: string): Promise<void> {
    this.blocks.delete(`${blockerId}:${blockedId}`);
  }
  async isBlockedEitherWay(userA: string, userB: string): Promise<boolean> {
    return this.blocks.has(`${userA}:${userB}`) || this.blocks.has(`${userB}:${userA}`);
  }
  async listBlockedUserIdsEitherWay(userId: string): Promise<string[]> {
    const set = new Set<string>();
    for (const pair of this.blocks) {
      const [a, b] = pair.split(":");
      if (a === userId && b) set.add(b);
      if (b === userId && a) set.add(a);
    }
    return [...set];
  }

  async getPublicProfile(
    username: string,
    viewerUserId: string | null,
  ): Promise<PublicProfileSummary | null> {
    const acc = await this.userRepo.findAccountByUsername(username);
    if (!acc) return null;
    const uid = acc.user.id;

    let followersCount = 0;
    let followingCount = 0;
    for (const pair of this.follows) {
      const [a, b] = pair.split(":");
      if (b === uid) followersCount += 1;
      if (a === uid) followingCount += 1;
    }

    const publicCollectionsCount = [...this.collectionRepo.collections.values()].filter(
      (c) => c.ownerId === uid && c.visibility === "PUBLIC" && !c.isArchived,
    ).length;
    const reviewsCount = [...this.reviews.values()].filter(
      (r) => r.userId === uid && !r.isRemoved,
    ).length;

    const watchedCount = (await this.libraryRepo.listAllWatchEntriesForUser(uid)).filter(
      (w) => w.status === "WATCHED" || w.status === "REWATCH",
    ).length;

    return {
      userId: uid,
      username: acc.profile.username,
      displayName: acc.profile.displayName,
      bio: acc.profile.bio,
      avatarAssetKey: acc.profile.avatarAssetKey,
      bannerAssetKey: acc.profile.bannerAssetKey ?? null,
      accentTheme: acc.profile.accentTheme ?? "amber",
      pinnedFavoriteTitleIds: acc.profile.pinnedFavoriteTitleIds ?? [],
      showPassportPublicly: acc.profile.showPassportPublicly ?? true,
      isPrivate: acc.profile.isPrivate,
      joinedAt: acc.profile.createdAt.toISOString(),
      followersCount,
      followingCount,
      publicCollectionsCount,
      reviewsCount,
      watchedCount,
      viewerFollows: viewerUserId ? this.follows.has(`${viewerUserId}:${uid}`) : false,
      viewerBlocked: viewerUserId ? this.blocks.has(`${viewerUserId}:${uid}`) : false,
      viewerMuted: viewerUserId ? this.mutes.has(`${viewerUserId}:${uid}`) : false,
    };
  }

  async listFollowers(
    targetUserId: string,
    viewerUserId: string | null,
    limit: number,
  ): Promise<ProfileFollowUser[]> {
    const out: ProfileFollowUser[] = [];
    for (const pair of this.follows) {
      const [followerId, followingId] = pair.split(":");
      if (followingId !== targetUserId || !followerId) continue;
      const acc = await this.userRepo.findAccountById(followerId);
      if (!acc || acc.user.deletedAt) continue;
      out.push({
        userId: followerId,
        username: acc.profile.username,
        displayName: acc.profile.displayName,
        bio: acc.profile.bio,
        avatarAssetKey: acc.profile.avatarAssetKey,
        viewerFollows: viewerUserId ? this.follows.has(`${viewerUserId}:${followerId}`) : false,
      });
      if (out.length >= limit) break;
    }
    return out;
  }

  async listFollowing(
    targetUserId: string,
    viewerUserId: string | null,
    limit: number,
  ): Promise<ProfileFollowUser[]> {
    const out: ProfileFollowUser[] = [];
    for (const pair of this.follows) {
      const [followerId, followingId] = pair.split(":");
      if (followerId !== targetUserId || !followingId) continue;
      const acc = await this.userRepo.findAccountById(followingId);
      if (!acc || acc.user.deletedAt) continue;
      out.push({
        userId: followingId,
        username: acc.profile.username,
        displayName: acc.profile.displayName,
        bio: acc.profile.bio,
        avatarAssetKey: acc.profile.avatarAssetKey,
        viewerFollows: viewerUserId ? this.follows.has(`${viewerUserId}:${followingId}`) : false,
      });
      if (out.length >= limit) break;
    }
    return out;
  }

  async listMutualFollowers(
    viewerUserId: string,
    targetUserId: string,
    limit: number,
  ): Promise<{ items: ProfileFollowUser[]; totalCount: number }> {
    const viewerFollowing = new Set(await this.listFollowingIds(viewerUserId));
    const all: ProfileFollowUser[] = [];
    for (const pair of this.follows) {
      const [followerId, followingId] = pair.split(":");
      if (followingId !== targetUserId || !followerId || !viewerFollowing.has(followerId)) continue;
      const acc = await this.userRepo.findAccountById(followerId);
      if (!acc || acc.user.deletedAt) continue;
      all.push({
        userId: followerId,
        username: acc.profile.username,
        displayName: acc.profile.displayName,
        bio: acc.profile.bio,
        avatarAssetKey: acc.profile.avatarAssetKey,
        viewerFollows: true,
      });
    }
    return { items: all.slice(0, limit), totalCount: all.length };
  }

  async listUserReviews(userId: string, limit: number): Promise<ProfileReviewItem[]> {
    const ratings = await this.libraryRepo.getRatingsMapForUser(userId);
    const items = [...this.reviews.values()]
      .filter((r) => r.userId === userId && !r.isRemoved)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit);

    const out: ProfileReviewItem[] = [];
    for (const r of items) {
      const title = await this.catalogRepo.getTitleDetailById(r.titleId);
      out.push({
        id: r.id,
        titleId: r.titleId,
        titleName: title?.canonicalTitle ?? "Unknown Title",
        titleYear: title?.releaseYear ?? null,
        posterUrl: title?.posterUrl ?? null,
        body: r.body,
        containsSpoilers: r.containsSpoilers,
        screeningContext: r.screeningContext,
        authorRating: ratings.get(r.titleId) ?? null,
        helpfulCount: r.helpfulCount,
        createdAt: r.createdAt.toISOString(),
      });
    }
    return out;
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
    now: Date,
  ): Promise<Review> {
    const existing = [...this.reviews.values()].find(
      (r) => r.userId === input.userId && r.titleId === input.titleId,
    );
    const acc = await this.userRepo.findAccountById(input.userId);
    const rating = this.libraryRepo.ratings.get(`${input.userId}:${input.titleId}`)?.score ?? null;

    const review: Review = existing
      ? { ...existing, ...input, updatedAt: now, authorRating: rating }
      : {
          id: randomUUID(),
          ...input,
          helpfulCount: 0,
          isRemoved: false,
          removedReason: null,
          createdAt: now,
          updatedAt: now,
          author: acc
            ? {
                userId: acc.user.id,
                username: acc.profile.username,
                displayName: acc.profile.displayName,
              }
            : undefined,
          authorRating: rating,
        };
    this.reviews.set(review.id, review);
    return review;
  }

  async deleteReview(userId: string, titleId: string): Promise<boolean> {
    const target = [...this.reviews.values()].find(
      (r) => r.userId === userId && r.titleId === titleId,
    );
    if (!target) return false;
    this.reviews.delete(target.id);
    return true;
  }

  async findReviewById(reviewId: string): Promise<Review | null> {
    return this.reviews.get(reviewId) ?? null;
  }

  async listTitleReviews(params: {
    titleId: string;
    sort: "newest" | "helpful";
    excludedUserIds: string[];
    cursor?: string;
    limit: number;
  }): Promise<{ items: Review[]; nextCursor: string | null }> {
    const excluded = new Set(params.excludedUserIds);
    const list = [...this.reviews.values()]
      .filter((r) => r.titleId === params.titleId && !r.isRemoved && !excluded.has(r.userId))
      .sort((a, b) =>
        params.sort === "helpful"
          ? b.helpfulCount - a.helpfulCount || b.createdAt.getTime() - a.createdAt.getTime()
          : b.createdAt.getTime() - a.createdAt.getTime(),
      );

    const offset = params.cursor ? Number.parseInt(params.cursor, 10) || 0 : 0;
    const sliced = list.slice(offset, offset + params.limit + 1);
    const hasMore = sliced.length > params.limit;
    return {
      items: sliced.slice(0, params.limit),
      nextCursor: hasMore ? String(offset + params.limit) : null,
    };
  }

  async listRatingScoresForTitle(titleId: string): Promise<number[]> {
    return [...this.libraryRepo.ratings.values()]
      .filter((r) => r.titleId === titleId)
      .map((r) => r.score);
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
    now: Date,
  ): Promise<Post> {
    const acc = await this.userRepo.findAccountById(input.authorId);
    const titleDetail = input.titleId
      ? await this.catalogRepo.getTitleDetailById(input.titleId)
      : null;

    const post: Post = {
      id: randomUUID(),
      ...input,
      isRemoved: false,
      createdAt: now,
      updatedAt: now,
      author: acc
        ? {
            userId: acc.user.id,
            username: acc.profile.username,
            displayName: acc.profile.displayName,
          }
        : undefined,
      title: titleDetail
        ? {
            id: titleDetail.id,
            canonicalTitle: titleDetail.canonicalTitle,
            releaseYear: titleDetail.releaseYear,
            posterUrl: titleDetail.posterUrl,
          }
        : null,
      likesCount: 0,
      commentsCount: 0,
      viewerLiked: false,
      viewerBookmarked: false,
    };
    this.posts.set(post.id, post);
    this.comments.set(post.id, []);
    return post;
  }

  async findPostById(postId: string): Promise<Post | null> {
    return this.posts.get(postId) ?? null;
  }

  async deletePost(postId: string, authorId: string): Promise<boolean> {
    const post = this.posts.get(postId);
    if (!post || post.authorId !== authorId) return false;
    this.posts.delete(postId);
    this.comments.delete(postId);
    return true;
  }

  async listFeedPosts(params: {
    viewerUserId: string | null;
    authorIds?: string[];
    titleId?: string;
    excludedAuthorIds: string[];
    cursor?: string;
    limit: number;
  }): Promise<{ items: Post[]; nextCursor: string | null }> {
    const allowed = params.authorIds ? new Set(params.authorIds) : null;
    const excluded = new Set(params.excludedAuthorIds);
    const list = [...this.posts.values()]
      .filter(
        (p) =>
          !p.isRemoved &&
          !excluded.has(p.authorId) &&
          (!allowed || allowed.has(p.authorId)) &&
          (!params.titleId || p.titleId === params.titleId),
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const offset = params.cursor ? Number.parseInt(params.cursor, 10) || 0 : 0;
    const sliced = list.slice(offset, offset + params.limit + 1);
    const hasMore = sliced.length > params.limit;

    const items = sliced.slice(0, params.limit).map((p) => {
      const postReactions = [...this.reactions.values()].filter(
        (r) => r.targetType === "POST" && r.targetId === p.id,
      );
      return {
        ...p,
        likesCount: postReactions.filter((r) => r.kind === "LIKE").length,
        commentsCount: (this.comments.get(p.id) ?? []).filter((c) => !c.isRemoved).length,
        viewerLiked: Boolean(
          params.viewerUserId &&
            postReactions.some((r) => r.userId === params.viewerUserId && r.kind === "LIKE"),
        ),
        viewerBookmarked: Boolean(
          params.viewerUserId &&
            postReactions.some((r) => r.userId === params.viewerUserId && r.kind === "BOOKMARK"),
        ),
      };
    });

    return { items, nextCursor: hasMore ? String(offset + params.limit) : null };
  }

  async createComment(
    input: {
      postId: string;
      authorId: string;
      parentCommentId: string | null;
      body: string;
      containsSpoilers: boolean;
    },
    now: Date,
  ): Promise<Comment> {
    const acc = await this.userRepo.findAccountById(input.authorId);
    const comment: Comment = {
      id: randomUUID(),
      ...input,
      isRemoved: false,
      createdAt: now,
      updatedAt: now,
      author: acc
        ? {
            userId: acc.user.id,
            username: acc.profile.username,
            displayName: acc.profile.displayName,
          }
        : undefined,
    };
    const list = this.comments.get(input.postId) ?? [];
    list.push(comment);
    this.comments.set(input.postId, list);
    return comment;
  }

  async listPostComments(params: {
    postId: string;
    excludedAuthorIds: string[];
    limit: number;
  }): Promise<Comment[]> {
    const excluded = new Set(params.excludedAuthorIds);
    return (this.comments.get(params.postId) ?? [])
      .filter((c) => !c.isRemoved && !excluded.has(c.authorId))
      .slice(0, params.limit);
  }

  async upsertReaction(
    input: {
      userId: string;
      targetType: ReactionTargetType;
      targetId: string;
      kind: ReactionKind;
    },
    now: Date,
  ): Promise<Reaction> {
    const key = `${input.userId}:${input.targetType}:${input.targetId}:${input.kind}`;
    const existing = this.reactions.get(key);
    const rec: Reaction = existing ?? { id: randomUUID(), ...input, createdAt: now };
    this.reactions.set(key, rec);

    if (input.targetType === "REVIEW" && input.kind === "HELPFUL") {
      const review = this.reviews.get(input.targetId);
      if (review) {
        review.helpfulCount = [...this.reactions.values()].filter(
          (r) => r.targetType === "REVIEW" && r.targetId === input.targetId && r.kind === "HELPFUL",
        ).length;
      }
    }
    return rec;
  }

  async deleteReaction(input: {
    userId: string;
    targetType: ReactionTargetType;
    targetId: string;
    kind: ReactionKind;
  }): Promise<boolean> {
    const key = `${input.userId}:${input.targetType}:${input.targetId}:${input.kind}`;
    const deleted = this.reactions.delete(key);
    if (deleted && input.targetType === "REVIEW" && input.kind === "HELPFUL") {
      const review = this.reviews.get(input.targetId);
      if (review) {
        review.helpfulCount = [...this.reactions.values()].filter(
          (r) => r.targetType === "REVIEW" && r.targetId === input.targetId && r.kind === "HELPFUL",
        ).length;
      }
    }
    return deleted;
  }

  async createReport(
    input: {
      reporterUserId: string;
      targetType: ReportTargetType;
      targetId: string;
      reason: ReportReason;
      details: string | null;
    },
    now: Date,
  ): Promise<Report> {
    const report: Report = {
      id: randomUUID(),
      ...input,
      status: "OPEN",
      appealNote: null,
      createdAt: now,
      updatedAt: now,
    };
    this.reports.set(report.id, report);
    return report;
  }

  async findReportById(reportId: string): Promise<Report | null> {
    return this.reports.get(reportId) ?? null;
  }

  async listModerationReports(statuses: ReportStatus[], limit: number): Promise<Report[]> {
    const allowed = new Set(statuses);
    return [...this.reports.values()]
      .filter((r) => allowed.has(r.status))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit);
  }

  async updateReportStatus(
    reportId: string,
    status: ReportStatus,
    appealNote?: string | null,
  ): Promise<Report> {
    const rec = this.reports.get(reportId);
    if (!rec) throw new Error("Report not found");
    rec.status = status;
    if (appealNote !== undefined) rec.appealNote = appealNote;
    rec.updatedAt = new Date();
    return rec;
  }

  async applyContentModeration(params: {
    targetType: ReportTargetType;
    targetId: string;
    removed: boolean;
    reason: string;
  }): Promise<{ contentOwnerUserId: string | null }> {
    if (params.targetType === "POST") {
      const post = this.posts.get(params.targetId);
      if (post) {
        post.isRemoved = params.removed;
        return { contentOwnerUserId: post.authorId };
      }
    }
    if (params.targetType === "REVIEW") {
      const rev = this.reviews.get(params.targetId);
      if (rev) {
        rev.isRemoved = params.removed;
        rev.removedReason = params.removed ? params.reason : null;
        return { contentOwnerUserId: rev.userId };
      }
    }
    if (params.targetType === "COMMENT") {
      for (const list of this.comments.values()) {
        const c = list.find((item) => item.id === params.targetId);
        if (c) {
          c.isRemoved = params.removed;
          return { contentOwnerUserId: c.authorId };
        }
      }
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
    now: Date,
  ): Promise<ModerationAction> {
    const rec: ModerationAction = { id: randomUUID(), ...input, createdAt: now };
    this.moderationActions.push(rec);
    return rec;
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
    now: Date,
  ): Promise<Notification> {
    const notif: Notification = { id: randomUUID(), ...input, readAt: null, createdAt: now };
    this.notifications.unshift(notif);
    return notif;
  }

  async listNotifications(userId: string, limit: number): Promise<Notification[]> {
    return this.notifications.filter((n) => n.recipientUserId === userId).slice(0, limit);
  }

  async markNotificationRead(
    userId: string,
    notificationId: string,
    readAt: Date,
  ): Promise<boolean> {
    const n = this.notifications.find(
      (item) => item.id === notificationId && item.recipientUserId === userId,
    );
    if (!n) return false;
    n.readAt = readAt;
    return true;
  }
}
