import { inject, injectable } from "inversify";
import {
  assertCanEditCollectionItems,
  assertCanManageCollection,
  assertValidRatingScore,
  computeChallengeProgress,
  ConflictError,
  evaluateCollectionAccess,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  type AuthenticatedPrincipal,
  type ChallengeConfig,
  type Collection,
  type CollectionDetail,
  type CollectionItem,
  type CollectionItemTargetType,
  type CollectionMember,
  type CollectionMemberRole,
  type CollectionSortMode,
  type CollectionType,
  type Rating,
  type SeriesProgressSummary,
  type SmartCollectionFilter,
  type Visibility,
  type WatchEntry,
  type WatchHistoryStats,
  type WatchStatus,
} from "@cinebridge/domain";
import { TYPES } from "../tokens.js";
import type { CatalogRepository } from "../ports/catalog.js";
import type {
  CollectionRepository,
  ListWatchHistoryParams,
  PersonalLibraryRepository,
} from "../ports/library.js";
import type { AuditEventRepository, UserRepository } from "../ports/repositories.js";
import type { Clock, TokenService } from "../ports/services.js";

@injectable()
export class PersonalLibraryUseCase {
  constructor(
    @inject(TYPES.PersonalLibraryRepository)
    private readonly libraryRepo: PersonalLibraryRepository,
    @inject(TYPES.CatalogRepository) private readonly catalogRepo: CatalogRepository,
    @inject(TYPES.Clock) private readonly clock: Clock,
  ) {}

  async listWatchHistory(
    principal: AuthenticatedPrincipal,
    params: Omit<ListWatchHistoryParams, "userId">,
  ) {
    return this.libraryRepo.listWatchEntries({
      ...params,
      userId: principal.userId,
    });
  }

  async getTitlePersonalState(
    principal: AuthenticatedPrincipal,
    titleId: string,
  ): Promise<{
    titleId: string;
    watchEntry: WatchEntry | null;
    rating: { score: number } | null;
  }> {
    const [entries, ratingsMap] = await Promise.all([
      this.libraryRepo.listAllWatchEntriesForUser(principal.userId),
      this.libraryRepo.getRatingsMapForUser(principal.userId, [titleId]),
    ]);
    const watchEntry = entries.find((e) => e.titleId === titleId) ?? null;
    const score = ratingsMap.get(titleId);
    return {
      titleId,
      watchEntry,
      rating: score !== undefined ? { score } : null,
    };
  }

  async upsertWatchEntry(
    principal: AuthenticatedPrincipal,
    titleId: string,
    input: {
      status: WatchStatus;
      isFavorite?: boolean;
      rewatchCount?: number;
      watchedAt?: string | null;
      notes?: string | null;
    },
  ): Promise<WatchEntry> {
    const title = await this.catalogRepo.getTitleDetailById(titleId);
    if (!title || title.isTombstoned) {
      throw new NotFoundError("Title", titleId);
    }

    const now = this.clock.now();
    const watchedAt =
      input.watchedAt === undefined
        ? input.status === "WATCHED" || input.status === "REWATCH"
          ? now
          : null
        : input.watchedAt
          ? new Date(input.watchedAt)
          : null;

    return this.libraryRepo.upsertWatchEntry(
      {
        userId: principal.userId,
        titleId,
        status: input.status,
        isFavorite: input.isFavorite,
        rewatchCount: input.rewatchCount,
        watchedAt,
        notes: input.notes,
      },
      now,
    );
  }

  async deleteWatchEntry(principal: AuthenticatedPrincipal, titleId: string): Promise<void> {
    const deleted = await this.libraryRepo.deleteWatchEntry(principal.userId, titleId);
    if (!deleted) {
      throw new NotFoundError("WatchEntry", titleId);
    }
  }

  async upsertRating(
    principal: AuthenticatedPrincipal,
    titleId: string,
    score: number,
  ): Promise<Rating> {
    assertValidRatingScore(score);
    const title = await this.catalogRepo.getTitleDetailById(titleId);
    if (!title || title.isTombstoned) {
      throw new NotFoundError("Title", titleId);
    }
    return this.libraryRepo.upsertRating(principal.userId, titleId, score, this.clock.now());
  }

  async deleteRating(principal: AuthenticatedPrincipal, titleId: string): Promise<void> {
    const deleted = await this.libraryRepo.deleteRating(principal.userId, titleId);
    if (!deleted) {
      throw new NotFoundError("Rating", titleId);
    }
  }

  async checkInEpisode(
    principal: AuthenticatedPrincipal,
    seriesId: string,
    episodeId: string,
  ): Promise<SeriesProgressSummary> {
    const series = await this.catalogRepo.getSeriesSeasons(seriesId);
    if (!series) {
      throw new NotFoundError("Series", seriesId);
    }

    let matchedSeasonId: string | null = null;
    for (const season of series.seasons) {
      if ((season.episodes ?? []).some((ep) => ep.id === episodeId)) {
        matchedSeasonId = season.id;
        break;
      }
    }
    if (!matchedSeasonId) {
      throw new NotFoundError("Episode", episodeId);
    }

    await this.libraryRepo.checkInEpisode(
      principal.userId,
      seriesId,
      matchedSeasonId,
      episodeId,
      this.clock.now(),
    );

    const progress = await this.libraryRepo.getSeriesProgress(principal.userId, seriesId);
    if (!progress) {
      throw new NotFoundError("Series", seriesId);
    }
    return progress;
  }

  async uncheckEpisode(
    principal: AuthenticatedPrincipal,
    seriesId: string,
    episodeId: string,
  ): Promise<SeriesProgressSummary> {
    await this.libraryRepo.uncheckEpisode(principal.userId, episodeId);
    const progress = await this.libraryRepo.getSeriesProgress(principal.userId, seriesId);
    if (!progress) {
      throw new NotFoundError("Series", seriesId);
    }
    return progress;
  }

  async getSeriesProgress(
    principal: AuthenticatedPrincipal,
    seriesId: string,
  ): Promise<SeriesProgressSummary> {
    const progress = await this.libraryRepo.getSeriesProgress(principal.userId, seriesId);
    if (!progress) {
      throw new NotFoundError("Series", seriesId);
    }
    return progress;
  }

  async getWatchHistoryStats(principal: AuthenticatedPrincipal): Promise<WatchHistoryStats> {
    return this.libraryRepo.getWatchHistoryStats(principal.userId);
  }

  /**
   * Exports strictly first-party user watch history and ratings.
   * Omits restricted third-party fields (overviews, artwork URLs, revenue, etc.) per Rights Gate.
   */
  async exportWatchHistory(principal: AuthenticatedPrincipal) {
    const entries = await this.libraryRepo.listAllWatchEntriesForUser(principal.userId);
    return {
      exportedAt: this.clock.now().toISOString(),
      schemaVersion: "1.0",
      firstPartyOnly: true,
      entries: entries.map((entry) => ({
        titleId: entry.titleId,
        canonicalTitle: entry.title?.canonicalTitle ?? null,
        releaseYear: entry.title?.releaseYear ?? null,
        type: entry.title?.type ?? null,
        status: entry.status,
        isFavorite: entry.isFavorite,
        rewatchCount: entry.rewatchCount,
        watchedAt: entry.watchedAt ? entry.watchedAt.toISOString() : null,
        rating: entry.rating ?? null,
        notes: entry.notes,
      })),
    };
  }

  async importWatchHistory(
    principal: AuthenticatedPrincipal,
    entries: Array<{
      titleId?: string;
      title?: string;
      releaseYear?: number;
      status: WatchStatus;
      isFavorite?: boolean;
      watchedAt?: string | null;
      rating?: number;
      notes?: string | null;
    }>,
  ) {
    const now = this.clock.now();
    let imported = 0;
    let skipped = 0;
    const errors: Array<{ index: number; reason: string }> = [];

    for (let idx = 0; idx < entries.length; idx++) {
      const item = entries[idx]!;
      let resolvedTitleId: string | null = null;

      if (item.titleId) {
        const detail = await this.catalogRepo.getTitleDetailById(item.titleId);
        if (detail && !detail.isTombstoned) {
          resolvedTitleId = detail.id;
        }
      } else if (item.title) {
        const search = await this.catalogRepo.searchTitles({
          q: item.title,
          yearFrom: item.releaseYear,
          yearTo: item.releaseYear,
          limit: 5,
        });
        const exact = search.items.find(
          (t) => t.canonicalTitle.toLowerCase() === item.title!.trim().toLowerCase(),
        );
        resolvedTitleId = (exact ?? search.items[0])?.id ?? null;
      }

      if (!resolvedTitleId) {
        skipped += 1;
        errors.push({ index: idx, reason: "No matching canonical catalog title found" });
        continue;
      }

      await this.libraryRepo.upsertWatchEntry(
        {
          userId: principal.userId,
          titleId: resolvedTitleId,
          status: item.status,
          isFavorite: item.isFavorite,
          watchedAt: item.watchedAt ? new Date(item.watchedAt) : null,
          notes: item.notes,
        },
        now,
      );

      if (item.rating !== undefined) {
        assertValidRatingScore(item.rating);
        await this.libraryRepo.upsertRating(principal.userId, resolvedTitleId, item.rating, now);
      }
      imported += 1;
    }

    return { imported, skipped, errors };
  }
}

@injectable()
export class CollectionUseCase {
  constructor(
    @inject(TYPES.CollectionRepository) private readonly collectionRepo: CollectionRepository,
    @inject(TYPES.PersonalLibraryRepository)
    private readonly libraryRepo: PersonalLibraryRepository,
    @inject(TYPES.CatalogRepository) private readonly catalogRepo: CatalogRepository,
    @inject(TYPES.UserRepository) private readonly userRepo: UserRepository,
    @inject(TYPES.AuditEventRepository) private readonly auditEvents: AuditEventRepository,
    @inject(TYPES.TokenService) private readonly tokenService: TokenService,
    @inject(TYPES.Clock) private readonly clock: Clock,
  ) {}

  private sortItems(
    items: CollectionItem[],
    sortMode: CollectionSortMode,
    ratingsMap: Map<string, number>,
  ): CollectionItem[] {
    const active = items
      .filter((i) => !i.isTombstoned)
      .map((i) => ({
        ...i,
        ownerRating: i.titleId ? (ratingsMap.get(i.titleId) ?? i.ownerRating ?? null) : null,
      }));

    if (sortMode === "ADDED_AT_DESC") {
      return active.sort((a, b) => b.addedAt.getTime() - a.addedAt.getTime());
    }
    if (sortMode === "RELEASE_YEAR_DESC") {
      return active.sort(
        (a, b) => (b.title?.releaseYear ?? -1) - (a.title?.releaseYear ?? -1) || a.position - b.position,
      );
    }
    if (sortMode === "RATING_DESC") {
      return active.sort(
        (a, b) => (b.ownerRating ?? -1) - (a.ownerRating ?? -1) || a.position - b.position,
      );
    }
    return active.sort((a, b) => a.position - b.position);
  }

  private async enrichDetail(
    detail: CollectionDetail,
    viewerUserId: string | null,
  ): Promise<CollectionDetail> {
    let items = detail.items;
    if (detail.type === "SMART" && detail.smartFilter) {
      items = await this.libraryRepo.evaluateSmartFilter(detail.ownerId, detail.smartFilter);
    }

    const titleIds = items.map((i) => i.titleId).filter((id): id is string => Boolean(id));
    const ratingsMap = await this.libraryRepo.getRatingsMapForUser(detail.ownerId, titleIds);
    const sortedItems = this.sortItems(items, detail.sortMode, ratingsMap);

    const challengeProgress =
      detail.type === "CHALLENGE" && detail.challengeConfig
        ? computeChallengeProgress(detail.challengeConfig, sortedItems)
        : null;

    const isOwner = viewerUserId !== null && viewerUserId === detail.ownerId;
    return {
      ...detail,
      // Never expose shareTokenHash or collaborator list to non-owners
      shareTokenHash: isOwner ? detail.shareTokenHash : null,
      members: isOwner ? detail.members : [],
      items: sortedItems,
      itemCount: sortedItems.length,
      challengeProgress,
    };
  }

  async createCollection(
    principal: AuthenticatedPrincipal,
    input: {
      name: string;
      description?: string | null;
      type: CollectionType;
      visibility?: Visibility;
      coverAssetKey?: string | null;
      theme?: string | null;
      tags?: string[];
      sortMode: CollectionSortMode;
      smartFilter?: SmartCollectionFilter | null;
      challengeConfig?: ChallengeConfig | null;
    },
  ): Promise<Collection> {
    if (input.type === "SMART" && !input.smartFilter) {
      throw new ValidationError("Smart collections require a smartFilter configuration", {
        field: "smartFilter",
      });
    }
    if (input.type === "CHALLENGE" && !input.challengeConfig) {
      throw new ValidationError("Challenge collections require a challengeConfig", {
        field: "challengeConfig",
      });
    }

    const defaultVisibility: Visibility =
      input.type === "PRIVATE_ARCHIVE" || input.type === "CINEMA_MEMORIES"
        ? "PRIVATE"
        : input.type === "SHARED"
          ? "FRIENDS"
          : "PRIVATE";

    return this.collectionRepo.create(
      {
        ownerId: principal.userId,
        name: input.name.trim(),
        description: input.description ?? null,
        type: input.type,
        visibility: input.visibility ?? defaultVisibility,
        coverAssetKey: input.coverAssetKey ?? null,
        theme: input.theme ?? null,
        tags: [...new Set((input.tags ?? []).map((t) => t.toLowerCase().trim()).filter(Boolean))],
        sortMode: input.sortMode,
        smartFilter: input.smartFilter ?? null,
        challengeConfig: input.challengeConfig ?? null,
      },
      this.clock.now(),
    );
  }

  async listMyCollections(
    principal: AuthenticatedPrincipal,
    params: { type?: CollectionType; includeArchived?: boolean; limit: number },
  ) {
    return this.collectionRepo.listForUser({
      userId: principal.userId,
      type: params.type,
      includeArchived: params.includeArchived,
      limit: params.limit,
    });
  }

  async listPublicCollections(params: {
    q?: string;
    tag?: string;
    cursor?: string;
    limit: number;
  }) {
    const page = await this.collectionRepo.listPublic(params);
    // Double-guard: strictly ensure only PUBLIC, non-archived collections leave this boundary
    return {
      items: page.items
        .filter((c) => c.visibility === "PUBLIC" && !c.isArchived)
        .map((c) => ({ ...c, shareTokenHash: null })),
      nextCursor: page.nextCursor,
    };
  }

  async getCollection(
    viewer: AuthenticatedPrincipal | null,
    collectionId: string,
    rawShareToken?: string,
  ): Promise<CollectionDetail> {
    const detail = await this.collectionRepo.getDetail(collectionId);
    if (!detail) {
      throw new NotFoundError("Collection", collectionId);
    }

    const membership = viewer
      ? await this.collectionRepo.findMember(collectionId, viewer.userId)
      : null;

    const shareTokenHashMatch =
      Boolean(rawShareToken) &&
      Boolean(detail.shareTokenHash) &&
      this.tokenService.hashToken(rawShareToken!) === detail.shareTokenHash;

    const access = evaluateCollectionAccess({
      collection: detail,
      viewerUserId: viewer?.userId ?? null,
      membership,
      shareTokenHashMatch,
    });

    if (!access.canView) {
      // Return 404 for unauthorized private records to prevent resource-existence enumeration (IDOR)
      throw new NotFoundError("Collection", collectionId);
    }

    return this.enrichDetail(detail, viewer?.userId ?? null);
  }

  async getCollectionByShareToken(
    viewer: AuthenticatedPrincipal | null,
    rawShareToken: string,
  ): Promise<CollectionDetail> {
    if (!rawShareToken || rawShareToken.trim().length < 16) {
      throw new NotFoundError("SharedCollection");
    }
    const tokenHash = this.tokenService.hashToken(rawShareToken);
    const collection = await this.collectionRepo.findByShareTokenHash(tokenHash);
    if (!collection || collection.visibility === "PRIVATE") {
      throw new NotFoundError("SharedCollection");
    }

    return this.getCollection(viewer, collection.id, rawShareToken);
  }

  async updateCollection(
    principal: AuthenticatedPrincipal,
    collectionId: string,
    input: {
      name?: string;
      description?: string | null;
      visibility?: Visibility;
      coverAssetKey?: string | null;
      theme?: string | null;
      tags?: string[];
      sortMode?: CollectionSortMode;
      isPinned?: boolean;
      isArchived?: boolean;
      smartFilter?: SmartCollectionFilter | null;
      challengeConfig?: ChallengeConfig | null;
    },
    requestId: string | null,
  ): Promise<Collection> {
    const existing = await this.collectionRepo.findById(collectionId);
    if (!existing) {
      throw new NotFoundError("Collection", collectionId);
    }
    const access = evaluateCollectionAccess({
      collection: existing,
      viewerUserId: principal.userId,
      membership: null,
    });
    assertCanManageCollection(access);

    // Switching visibility to PRIVATE immediately revokes any active share link
    const revokeShareLink = input.visibility === "PRIVATE";

    const updated = await this.collectionRepo.update(
      collectionId,
      {
        ...input,
        ...(input.tags
          ? { tags: [...new Set(input.tags.map((t) => t.toLowerCase().trim()).filter(Boolean))] }
          : {}),
        ...(revokeShareLink ? { shareTokenHash: null } : {}),
      },
      this.clock.now(),
    );

    if (input.visibility && input.visibility !== existing.visibility) {
      await this.auditEvents.record({
        actorUserId: principal.userId,
        action: "collection.visibility_changed",
        targetType: "Collection",
        targetId: collectionId,
        requestId,
        metadata: {
          from: existing.visibility,
          to: input.visibility,
          shareLinkRevoked: revokeShareLink,
        },
      });
    }

    return updated;
  }

  async deleteCollection(
    principal: AuthenticatedPrincipal,
    collectionId: string,
  ): Promise<void> {
    const existing = await this.collectionRepo.findById(collectionId);
    if (!existing) {
      throw new NotFoundError("Collection", collectionId);
    }
    const access = evaluateCollectionAccess({
      collection: existing,
      viewerUserId: principal.userId,
      membership: null,
    });
    assertCanManageCollection(access);
    await this.collectionRepo.delete(collectionId);
  }

  async duplicateCollection(
    principal: AuthenticatedPrincipal,
    collectionId: string,
  ): Promise<Collection> {
    // Must have view permission on the source collection
    await this.getCollection(principal, collectionId);
    return this.collectionRepo.duplicate(collectionId, principal.userId, this.clock.now());
  }

  async addItem(
    principal: AuthenticatedPrincipal,
    collectionId: string,
    input: {
      targetType: CollectionItemTargetType;
      titleId?: string;
      cinemaVisitId?: string;
      note?: string | null;
    },
  ): Promise<CollectionItem> {
    const existing = await this.collectionRepo.findById(collectionId);
    if (!existing) {
      throw new NotFoundError("Collection", collectionId);
    }

    const membership = await this.collectionRepo.findMember(collectionId, principal.userId);
    const access = evaluateCollectionAccess({
      collection: existing,
      viewerUserId: principal.userId,
      membership,
    });
    assertCanEditCollectionItems(access);

    if (existing.type === "SMART") {
      throw new ValidationError("Cannot manually add items to a dynamic SMART collection");
    }

    if (input.targetType === "TITLE") {
      if (!input.titleId) {
        throw new ValidationError("titleId is required for TITLE collection items");
      }
      const title = await this.catalogRepo.getTitleDetailById(input.titleId);
      if (!title || title.isTombstoned) {
        throw new NotFoundError("Title", input.titleId);
      }
    } else if (input.targetType === "CINEMA_VISIT") {
      if (!input.cinemaVisitId) {
        throw new ValidationError("cinemaVisitId is required for CINEMA_VISIT collection items");
      }
      if (input.titleId) {
        const title = await this.catalogRepo.getTitleDetailById(input.titleId);
        if (!title || title.isTombstoned) {
          throw new NotFoundError("Title", input.titleId);
        }
      }
    }

    return this.collectionRepo.addItem(
      {
        collectionId,
        targetType: input.targetType,
        titleId: input.titleId ?? null,
        cinemaVisitId: input.cinemaVisitId ?? null,
        note: input.note ?? null,
        addedByUserId: principal.userId,
      },
      this.clock.now(),
    );
  }

  async updateItemNote(
    principal: AuthenticatedPrincipal,
    collectionId: string,
    itemId: string,
    note: string | null,
  ): Promise<CollectionItem> {
    const existing = await this.collectionRepo.findById(collectionId);
    if (!existing) throw new NotFoundError("Collection", collectionId);

    const membership = await this.collectionRepo.findMember(collectionId, principal.userId);
    const access = evaluateCollectionAccess({
      collection: existing,
      viewerUserId: principal.userId,
      membership,
    });
    assertCanEditCollectionItems(access);

    const updated = await this.collectionRepo.updateItemNote(collectionId, itemId, note);
    if (!updated) throw new NotFoundError("CollectionItem", itemId);
    return updated;
  }

  async removeItem(
    principal: AuthenticatedPrincipal,
    collectionId: string,
    itemId: string,
  ): Promise<void> {
    const existing = await this.collectionRepo.findById(collectionId);
    if (!existing) throw new NotFoundError("Collection", collectionId);

    const membership = await this.collectionRepo.findMember(collectionId, principal.userId);
    const access = evaluateCollectionAccess({
      collection: existing,
      viewerUserId: principal.userId,
      membership,
    });
    assertCanEditCollectionItems(access);

    const removed = await this.collectionRepo.removeItem(collectionId, itemId);
    if (!removed) throw new NotFoundError("CollectionItem", itemId);
  }

  async reorderItems(
    principal: AuthenticatedPrincipal,
    collectionId: string,
    orderedItemIds: string[],
  ): Promise<CollectionItem[]> {
    const existing = await this.collectionRepo.findById(collectionId);
    if (!existing) throw new NotFoundError("Collection", collectionId);

    const membership = await this.collectionRepo.findMember(collectionId, principal.userId);
    const access = evaluateCollectionAccess({
      collection: existing,
      viewerUserId: principal.userId,
      membership,
    });
    assertCanEditCollectionItems(access);

    const uniqueIds = new Set(orderedItemIds);
    if (uniqueIds.size !== orderedItemIds.length) {
      throw new ValidationError("Duplicate item IDs in reorder payload");
    }

    return this.collectionRepo.reorderItems(collectionId, orderedItemIds);
  }

  async generateShareLink(
    principal: AuthenticatedPrincipal,
    collectionId: string,
    requestId: string | null,
  ): Promise<{ shareToken: string; visibility: Visibility }> {
    const existing = await this.collectionRepo.findById(collectionId);
    if (!existing) throw new NotFoundError("Collection", collectionId);

    const access = evaluateCollectionAccess({
      collection: existing,
      viewerUserId: principal.userId,
      membership: null,
    });
    assertCanManageCollection(access);

    if (existing.visibility === "PRIVATE") {
      throw new ForbiddenError(
        "Change collection visibility to UNLISTED or PUBLIC before generating a share link",
        "PRIVATE_SHARE_DISALLOWED",
      );
    }

    const shareToken = this.tokenService.generateOpaqueToken();
    const shareTokenHash = this.tokenService.hashToken(shareToken);

    await this.collectionRepo.update(collectionId, { shareTokenHash }, this.clock.now());
    await this.auditEvents.record({
      actorUserId: principal.userId,
      action: "collection.share_link_created",
      targetType: "Collection",
      targetId: collectionId,
      requestId,
    });

    return { shareToken, visibility: existing.visibility };
  }

  async revokeShareLink(
    principal: AuthenticatedPrincipal,
    collectionId: string,
    requestId: string | null,
  ): Promise<void> {
    const existing = await this.collectionRepo.findById(collectionId);
    if (!existing) throw new NotFoundError("Collection", collectionId);

    const access = evaluateCollectionAccess({
      collection: existing,
      viewerUserId: principal.userId,
      membership: null,
    });
    assertCanManageCollection(access);

    await this.collectionRepo.update(collectionId, { shareTokenHash: null }, this.clock.now());
    await this.auditEvents.record({
      actorUserId: principal.userId,
      action: "collection.share_link_revoked",
      targetType: "Collection",
      targetId: collectionId,
      requestId,
    });
  }

  async inviteMember(
    principal: AuthenticatedPrincipal,
    collectionId: string,
    input: { userId?: string; username?: string; role: CollectionMemberRole },
  ): Promise<CollectionMember> {
    const existing = await this.collectionRepo.findById(collectionId);
    if (!existing) throw new NotFoundError("Collection", collectionId);

    const access = evaluateCollectionAccess({
      collection: existing,
      viewerUserId: principal.userId,
      membership: null,
    });
    assertCanManageCollection(access);

    const targetAccount = input.userId
      ? await this.userRepo.findAccountById(input.userId)
      : input.username
        ? await this.userRepo.findAccountByUsername(input.username.trim().toLowerCase())
        : null;

    if (!targetAccount || targetAccount.user.deletedAt) {
      throw new NotFoundError("User", input.userId ?? input.username);
    }

    if (targetAccount.user.id === principal.userId) {
      throw new ConflictError("Collection owner cannot be invited as a member");
    }

    return this.collectionRepo.upsertMember({
      collectionId,
      userId: targetAccount.user.id,
      role: input.role,
      status: "PENDING",
      invitedByUserId: principal.userId,
      now: this.clock.now(),
    });
  }

  async respondToInvite(
    principal: AuthenticatedPrincipal,
    collectionId: string,
    accept: boolean,
  ): Promise<CollectionMember> {
    const existing = await this.collectionRepo.findById(collectionId);
    if (!existing || existing.visibility === "PRIVATE") {
      throw new NotFoundError("Collection", collectionId);
    }

    const membership = await this.collectionRepo.findMember(collectionId, principal.userId);
    if (!membership || membership.status !== "PENDING") {
      throw new NotFoundError("CollectionInvite", collectionId);
    }

    return this.collectionRepo.upsertMember({
      collectionId,
      userId: principal.userId,
      role: membership.role,
      status: accept ? "ACCEPTED" : "REVOKED",
      invitedByUserId: membership.invitedByUserId,
      now: this.clock.now(),
    });
  }

  async updateMemberRole(
    principal: AuthenticatedPrincipal,
    collectionId: string,
    memberUserId: string,
    role: CollectionMemberRole,
  ): Promise<CollectionMember> {
    const existing = await this.collectionRepo.findById(collectionId);
    if (!existing) throw new NotFoundError("Collection", collectionId);

    const access = evaluateCollectionAccess({
      collection: existing,
      viewerUserId: principal.userId,
      membership: null,
    });
    assertCanManageCollection(access);

    const membership = await this.collectionRepo.findMember(collectionId, memberUserId);
    if (!membership) throw new NotFoundError("CollectionMember", memberUserId);

    return this.collectionRepo.upsertMember({
      collectionId,
      userId: memberUserId,
      role,
      status: membership.status,
      invitedByUserId: membership.invitedByUserId,
      now: this.clock.now(),
    });
  }

  async removeMember(
    principal: AuthenticatedPrincipal,
    collectionId: string,
    memberUserId: string,
  ): Promise<void> {
    const existing = await this.collectionRepo.findById(collectionId);
    if (!existing) throw new NotFoundError("Collection", collectionId);

    const isOwner = existing.ownerId === principal.userId;
    const isSelf = memberUserId === principal.userId;
    if (!isOwner && !isSelf) {
      throw new ForbiddenError("You cannot remove another collaborator from this collection");
    }

    const removed = await this.collectionRepo.removeMember(collectionId, memberUserId);
    if (!removed) throw new NotFoundError("CollectionMember", memberUserId);
  }
}
