import { randomUUID } from "node:crypto";
import { injectable } from "inversify";
import type {
  AddCollectionItemData,
  CollectionRepository,
  CreateCollectionData,
  ListWatchHistoryParams,
  PersonalLibraryRepository,
  UpdateCollectionData,
  UpsertWatchEntryData,
} from "@cinebridge/application";
import {
  ConflictError,
  normalizeCatalogTitle,
  ValidationError,
  type Collection,
  type CollectionDetail,
  type CollectionItem,
  type CollectionMember,
  type CollectionMemberRole,
  type CollectionMemberStatus,
  type CollectionType,
  type EpisodeProgress,
  type Rating,
  type SeriesProgressSummary,
  type SmartCollectionFilter,
  type WatchEntry,
  type WatchHistoryStats,
  type WatchStatus,
} from "@cinebridge/domain";
import type { InMemoryCatalogRepository } from "./catalog-in-memory.js";
import type { InMemoryUserRepository } from "./in-memory.js";

@injectable()
export class InMemoryPersonalLibraryRepository implements PersonalLibraryRepository {
  public readonly watchEntries = new Map<string, WatchEntry>();
  public readonly ratings = new Map<string, Rating>();
  public readonly episodeProgress = new Map<string, EpisodeProgress>();

  constructor(private readonly catalogRepo: InMemoryCatalogRepository) {}

  private key(userId: string, titleId: string): string {
    return `${userId}:${titleId}`;
  }

  private async hydrateTitle(titleId: string) {
    const detail = await this.catalogRepo.getTitleDetailById(titleId);
    if (!detail) return undefined;
    return detail;
  }

  async upsertWatchEntry(input: UpsertWatchEntryData, now: Date): Promise<WatchEntry> {
    const k = this.key(input.userId, input.titleId);
    const existing = this.watchEntries.get(k);
    const entry: WatchEntry = existing
      ? {
          ...existing,
          status: input.status,
          isFavorite: input.isFavorite ?? existing.isFavorite,
          rewatchCount: input.rewatchCount ?? existing.rewatchCount,
          watchedAt: input.watchedAt !== undefined ? input.watchedAt : existing.watchedAt,
          notes: input.notes !== undefined ? input.notes : existing.notes,
          updatedAt: now,
        }
      : {
          id: randomUUID(),
          userId: input.userId,
          titleId: input.titleId,
          status: input.status,
          isFavorite: input.isFavorite ?? false,
          rewatchCount: input.rewatchCount ?? 0,
          watchedAt: input.watchedAt ?? null,
          notes: input.notes ?? null,
          createdAt: now,
          updatedAt: now,
        };

    this.watchEntries.set(k, entry);
    return {
      ...entry,
      title: await this.hydrateTitle(entry.titleId),
      rating: this.ratings.get(k)?.score ?? null,
    };
  }

  async deleteWatchEntry(userId: string, titleId: string): Promise<boolean> {
    return this.watchEntries.delete(this.key(userId, titleId));
  }

  async listWatchEntries(params: ListWatchHistoryParams): Promise<{
    items: WatchEntry[];
    nextCursor: string | null;
  }> {
    const all = await this.listAllWatchEntriesForUser(params.userId);
    const filtered = all.filter((e) => {
      if (params.status && e.status !== params.status) return false;
      if (params.favoriteOnly && !e.isFavorite) return false;
      if (params.year !== undefined) {
        if (!e.watchedAt || e.watchedAt.getUTCFullYear() !== params.year) return false;
      }
      return true;
    });

    const offset = params.cursor ? Math.max(0, Number.parseInt(params.cursor, 10) || 0) : 0;
    const sliced = filtered.slice(offset, offset + params.limit + 1);
    const hasMore = sliced.length > params.limit;
    return {
      items: sliced.slice(0, params.limit),
      nextCursor: hasMore ? String(offset + params.limit) : null,
    };
  }

  async listAllWatchEntriesForUser(userId: string): Promise<WatchEntry[]> {
    const raw = [...this.watchEntries.values()]
      .filter((e) => e.userId === userId)
      .sort(
        (a, b) =>
          (b.watchedAt?.getTime() ?? b.updatedAt.getTime()) -
          (a.watchedAt?.getTime() ?? a.updatedAt.getTime()),
      );

    return Promise.all(
      raw.map(async (e) => ({
        ...e,
        title: await this.hydrateTitle(e.titleId),
        rating: this.ratings.get(this.key(userId, e.titleId))?.score ?? null,
      })),
    );
  }

  async upsertRating(userId: string, titleId: string, score: number, now: Date): Promise<Rating> {
    const k = this.key(userId, titleId);
    const existing = this.ratings.get(k);
    const rating: Rating = existing
      ? { ...existing, score, updatedAt: now }
      : { id: randomUUID(), userId, titleId, score, createdAt: now, updatedAt: now };
    this.ratings.set(k, rating);
    return rating;
  }

  async deleteRating(userId: string, titleId: string): Promise<boolean> {
    return this.ratings.delete(this.key(userId, titleId));
  }

  async getRatingsMapForUser(userId: string, titleIds?: string[]): Promise<Map<string, number>> {
    const allowed = titleIds && titleIds.length > 0 ? new Set(titleIds) : null;
    const map = new Map<string, number>();
    for (const r of this.ratings.values()) {
      if (r.userId !== userId) continue;
      if (allowed && !allowed.has(r.titleId)) continue;
      map.set(r.titleId, r.score);
    }
    return map;
  }

  async checkInEpisode(
    userId: string,
    titleId: string,
    seasonId: string,
    episodeId: string,
    watchedAt: Date,
  ): Promise<EpisodeProgress> {
    const k = `${userId}:${episodeId}`;
    const existing = this.episodeProgress.get(k);
    const rec: EpisodeProgress = existing
      ? { ...existing, watchedAt }
      : { id: randomUUID(), userId, titleId, seasonId, episodeId, watchedAt, createdAt: watchedAt };
    this.episodeProgress.set(k, rec);
    return rec;
  }

  async uncheckEpisode(userId: string, episodeId: string): Promise<boolean> {
    return this.episodeProgress.delete(`${userId}:${episodeId}`);
  }

  async getSeriesProgress(userId: string, titleId: string): Promise<SeriesProgressSummary | null> {
    const series = await this.catalogRepo.getSeriesSeasons(titleId);
    if (!series) return null;

    const allEps = series.seasons
      .sort((a, b) => a.seasonNumber - b.seasonNumber)
      .flatMap((s) =>
        (s.episodes ?? [])
          .filter((e) => !e.isSpecial)
          .sort((a, b) => a.episodeNumber - b.episodeNumber),
      );

    const watchedIds = new Set(
      [...this.episodeProgress.values()]
        .filter((p) => p.userId === userId && p.titleId === titleId)
        .map((p) => p.episodeId),
    );
    const watchedCount = allEps.filter((e) => watchedIds.has(e.id)).length;
    const nextEp = allEps.find((e) => !watchedIds.has(e.id)) ?? null;

    return {
      seriesId: titleId,
      watchedEpisodes: watchedCount,
      totalEpisodes: allEps.length,
      percentComplete: allEps.length > 0 ? Math.round((watchedCount / allEps.length) * 100) : 0,
      completed: allEps.length > 0 && watchedCount >= allEps.length,
      watchedEpisodeIds: [...watchedIds],
      nextEpisodeId: nextEp?.id ?? null,
    };
  }

  async getWatchHistoryStats(userId: string): Promise<WatchHistoryStats> {
    const entries = await this.listAllWatchEntriesForUser(userId);
    const userRatings = [...this.ratings.values()].filter((r) => r.userId === userId);

    const byStatus: Record<WatchStatus, number> = {
      WATCH_LATER: 0,
      WATCHING: 0,
      WATCHED: 0,
      DROPPED: 0,
      REWATCH: 0,
    };
    const countries = new Set<string>();
    const yearCounts = new Map<number, number>();
    const genreCounts = new Map<string, { slug: string; name: string; count: number }>();
    let favoritesCount = 0;
    let totalRewatches = 0;
    let completedSeriesCount = 0;
    let totalWatchedMinutes = 0;
    let watchlistMinutes = 0;
    let moviesCount = 0;
    let seriesCount = 0;

    for (const entry of entries) {
      byStatus[entry.status] += 1;
      if (entry.isFavorite) favoritesCount += 1;
      totalRewatches += entry.rewatchCount;
      const runtime = entry.title?.runtimeMinutes ?? (entry.title?.type === "SERIES" ? 50 : 110);
      if (entry.status === "WATCHED" || entry.status === "REWATCH") {
        totalWatchedMinutes += runtime * (1 + Math.max(0, entry.rewatchCount));
      } else if (entry.status === "WATCH_LATER") {
        watchlistMinutes += runtime;
      }
      if (entry.title?.type === "SERIES") seriesCount += 1;
      else if (entry.title?.type === "MOVIE") moviesCount += 1;
      for (const cc of entry.title?.originCountries ?? []) countries.add(cc.toUpperCase());
      for (const g of entry.title?.genres ?? []) {
        const prev = genreCounts.get(g.slug);
        genreCounts.set(g.slug, { slug: g.slug, name: g.name, count: (prev?.count ?? 0) + 1 });
      }
      if (entry.watchedAt) {
        const y = entry.watchedAt.getUTCFullYear();
        yearCounts.set(y, (yearCounts.get(y) ?? 0) + 1);
      }
      if (entry.title?.type === "SERIES" && entry.status === "WATCHED") {
        completedSeriesCount += 1;
      }
    }

    const avg =
      userRatings.length > 0
        ? Math.round(
            (userRatings.reduce((sum, r) => sum + r.score, 0) / userRatings.length) * 100,
          ) / 100
        : null;

    const scoreBuckets = new Map<number, number>();
    for (let s = 0.5; s <= 5.0; s += 0.5) scoreBuckets.set(s, 0);
    for (const r of userRatings) {
      const snapped = Math.round(r.score * 2) / 2;
      if (scoreBuckets.has(snapped)) {
        scoreBuckets.set(snapped, (scoreBuckets.get(snapped) ?? 0) + 1);
      }
    }

    return {
      totalEntries: entries.length,
      byStatus,
      favoritesCount,
      totalRewatches,
      ratedCount: userRatings.length,
      averageRating: avg,
      distinctCountries: [...countries].sort(),
      completedSeriesCount,
      watchedByYear: [...yearCounts.entries()]
        .sort(([a], [b]) => b - a)
        .map(([year, count]) => ({ year, count })),
      totalWatchedMinutes,
      watchlistMinutes,
      moviesCount,
      seriesCount,
      ratingDistribution: [...scoreBuckets.entries()].map(([score, count]) => ({ score, count })),
      topGenres: [...genreCounts.values()]
        .sort((a, b) => b.count - a.count)
        .slice(0, 8),
    };
  }

  async evaluateSmartFilter(
    ownerId: string,
    filter: SmartCollectionFilter,
  ): Promise<CollectionItem[]> {
    const entries = await this.listAllWatchEntriesForUser(ownerId);
    const matched = entries.filter((entry) => {
      if (filter.status && entry.status !== filter.status) return false;
      if (filter.favoriteOnly && !entry.isFavorite) return false;
      if (filter.minRating !== undefined && (entry.rating ?? 0) < filter.minRating) return false;
      if (filter.watchedYear !== undefined) {
        if (!entry.watchedAt || entry.watchedAt.getUTCFullYear() !== filter.watchedYear) {
          return false;
        }
      }
      if (filter.titleType && entry.title?.type !== filter.titleType) return false;
      if (filter.genre) {
        const gSlug = normalizeCatalogTitle(filter.genre).replace(/\s+/g, "-");
        if (!(entry.title?.genres ?? []).some((g) => g.slug === gSlug)) return false;
      }
      return true;
    });

    return matched.map((entry, idx) => ({
      id: entry.id,
      collectionId: "smart",
      targetType: "TITLE",
      titleId: entry.titleId,
      cinemaVisitId: null,
      position: idx,
      note: entry.notes,
      addedByUserId: ownerId,
      addedAt: entry.watchedAt ?? entry.updatedAt,
      isTombstoned: false,
      title: entry.title ?? null,
      ownerRating: entry.rating ?? null,
    }));
  }
}

@injectable()
export class InMemoryCollectionRepository implements CollectionRepository {
  public readonly collections = new Map<string, Collection>();
  public readonly items = new Map<string, CollectionItem[]>();
  public readonly members = new Map<string, CollectionMember[]>();

  constructor(
    private readonly catalogRepo: InMemoryCatalogRepository,
    private readonly userRepo: InMemoryUserRepository,
  ) {}

  async create(input: CreateCollectionData, now: Date): Promise<Collection> {
    const col: Collection = {
      id: randomUUID(),
      ...input,
      isPinned: false,
      isArchived: false,
      shareTokenHash: null,
      createdAt: now,
      updatedAt: now,
    };
    this.collections.set(col.id, col);
    this.items.set(col.id, []);
    this.members.set(col.id, []);
    return col;
  }

  async findById(collectionId: string): Promise<Collection | null> {
    return this.collections.get(collectionId) ?? null;
  }

  async findByShareTokenHash(shareTokenHash: string): Promise<Collection | null> {
    for (const col of this.collections.values()) {
      if (col.shareTokenHash === shareTokenHash) return col;
    }
    return null;
  }

  async getDetail(collectionId: string): Promise<CollectionDetail | null> {
    const col = this.collections.get(collectionId);
    if (!col) return null;

    const rawItems = (this.items.get(collectionId) ?? []).filter((i) => !i.isTombstoned);
    const hydratedItems = await Promise.all(
      rawItems
        .sort((a, b) => a.position - b.position)
        .map(async (item) => ({
          ...item,
          title: item.titleId ? await this.catalogRepo.getTitleDetailById(item.titleId) : null,
        })),
    );

    const rawMembers = this.members.get(collectionId) ?? [];
    const hydratedMembers = await Promise.all(
      rawMembers.map(async (m) => {
        const account = await this.userRepo.findAccountById(m.userId);
        return {
          ...m,
          username: account?.profile.username,
          displayName: account?.profile.displayName,
        };
      }),
    );

    return {
      ...col,
      items: hydratedItems,
      members: hydratedMembers,
      itemCount: hydratedItems.length,
      challengeProgress: null,
    };
  }

  async listForUser(params: {
    userId: string;
    type?: CollectionType;
    includeArchived?: boolean;
    limit: number;
  }): Promise<Array<Collection & { itemCount: number; previewPosters: string[] }>> {
    const out: Array<Collection & { itemCount: number; previewPosters: string[] }> = [];
    for (const col of this.collections.values()) {
      if (params.type && col.type !== params.type) continue;
      if (!params.includeArchived && col.isArchived) continue;
      const isOwner = col.ownerId === params.userId;
      const isAcceptedMember =
        col.visibility !== "PRIVATE" &&
        (this.members.get(col.id) ?? []).some(
          (m) => m.userId === params.userId && m.status === "ACCEPTED",
        );
      if (isOwner || isAcceptedMember) {
        const activeItems = (this.items.get(col.id) ?? []).filter((i) => !i.isTombstoned);
        const previewPosters = activeItems
          .map((i) => i.title?.posterUrl ?? null)
          .filter((u): u is string => Boolean(u))
          .slice(0, 4);
        out.push({ ...col, itemCount: activeItems.length, previewPosters });
      }
    }
    return out
      .sort(
        (a, b) =>
          Number(b.isPinned) - Number(a.isPinned) || b.updatedAt.getTime() - a.updatedAt.getTime(),
      )
      .slice(0, params.limit);
  }

  async listPublic(params: {
    q?: string;
    tag?: string;
    cursor?: string;
    limit: number;
  }): Promise<{
    items: Array<Collection & { itemCount: number; previewPosters: string[] }>;
    nextCursor: string | null;
  }> {
    const q = params.q?.toLowerCase();
    const list = [...this.collections.values()]
      .filter((c) => c.visibility === "PUBLIC" && !c.isArchived)
      .filter((c) => {
        if (q && !c.name.toLowerCase().includes(q) && !(c.description ?? "").toLowerCase().includes(q)) {
          return false;
        }
        if (params.tag && !c.tags.includes(params.tag.toLowerCase())) return false;
        return true;
      })
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());

    const offset = params.cursor ? Number.parseInt(params.cursor, 10) || 0 : 0;
    const sliced = list.slice(offset, offset + params.limit + 1);
    const hasMore = sliced.length > params.limit;
    return {
      items: sliced.slice(0, params.limit).map((c) => {
        const activeItems = (this.items.get(c.id) ?? []).filter((i) => !i.isTombstoned);
        return {
          ...c,
          itemCount: activeItems.length,
          previewPosters: activeItems
            .map((i) => i.title?.posterUrl ?? null)
            .filter((u): u is string => Boolean(u))
            .slice(0, 4),
        };
      }),
      nextCursor: hasMore ? String(offset + params.limit) : null,
    };
  }

  async update(collectionId: string, input: UpdateCollectionData, now: Date): Promise<Collection> {
    const col = this.collections.get(collectionId);
    if (!col) throw new Error("Collection not found");
    const updated: Collection = {
      ...col,
      ...input,
      updatedAt: now,
    };
    this.collections.set(collectionId, updated);
    return updated;
  }

  async delete(collectionId: string): Promise<void> {
    this.collections.delete(collectionId);
    this.items.delete(collectionId);
    this.members.delete(collectionId);
  }

  async duplicate(sourceCollectionId: string, newOwnerId: string, now: Date): Promise<Collection> {
    const src = this.collections.get(sourceCollectionId);
    if (!src) throw new Error("Source collection not found");

    const copy = await this.create(
      {
        ownerId: newOwnerId,
        name: `${src.name} (Copy)`,
        description: src.description,
        type: src.type,
        visibility: "PRIVATE",
        coverAssetKey: null,
        theme: src.theme,
        tags: [...src.tags],
        sortMode: src.sortMode,
        smartFilter: src.smartFilter,
        challengeConfig: src.challengeConfig,
      },
      now,
    );

    const srcItems = (this.items.get(sourceCollectionId) ?? []).filter(
      (i) => !i.isTombstoned && i.targetType === "TITLE" && i.titleId,
    );
    this.items.set(
      copy.id,
      srcItems.map((i, idx) => ({
        ...i,
        id: randomUUID(),
        collectionId: copy.id,
        position: idx,
        addedByUserId: newOwnerId,
        addedAt: now,
      })),
    );
    return copy;
  }

  async addItem(input: AddCollectionItemData, now: Date): Promise<CollectionItem> {
    const list = this.items.get(input.collectionId) ?? [];
    if (
      input.targetType === "TITLE" &&
      input.titleId &&
      list.some((i) => !i.isTombstoned && i.targetType === "TITLE" && i.titleId === input.titleId)
    ) {
      throw new ConflictError("This title is already in the collection", "ITEM_ALREADY_EXISTS");
    }
    if (
      input.targetType === "CINEMA_VISIT" &&
      input.cinemaVisitId &&
      list.some(
        (i) =>
          !i.isTombstoned &&
          i.targetType === "CINEMA_VISIT" &&
          i.cinemaVisitId === input.cinemaVisitId,
      )
    ) {
      throw new ConflictError("This cinema visit is already in the collection", "ITEM_ALREADY_EXISTS");
    }

    const maxPos = list.reduce((m, i) => (i.isTombstoned ? m : Math.max(m, i.position)), -1);
    const item: CollectionItem = {
      id: randomUUID(),
      collectionId: input.collectionId,
      targetType: input.targetType,
      titleId: input.titleId,
      cinemaVisitId: input.cinemaVisitId,
      position: maxPos + 1,
      note: input.note,
      addedByUserId: input.addedByUserId,
      addedAt: now,
      isTombstoned: false,
      title: input.titleId ? await this.catalogRepo.getTitleDetailById(input.titleId) : null,
    };
    list.push(item);
    this.items.set(input.collectionId, list);
    return item;
  }

  async updateItemNote(
    collectionId: string,
    itemId: string,
    note: string | null,
  ): Promise<CollectionItem | null> {
    const list = this.items.get(collectionId) ?? [];
    const item = list.find((i) => i.id === itemId && !i.isTombstoned);
    if (!item) return null;
    item.note = note;
    return item;
  }

  async removeItem(collectionId: string, itemId: string): Promise<boolean> {
    const list = this.items.get(collectionId) ?? [];
    const idx = list.findIndex((i) => i.id === itemId);
    if (idx < 0) return false;
    list.splice(idx, 1);
    return true;
  }

  async reorderItems(collectionId: string, orderedItemIds: string[]): Promise<CollectionItem[]> {
    const list = (this.items.get(collectionId) ?? []).filter((i) => !i.isTombstoned);
    const byId = new Map(list.map((i) => [i.id, i]));
    for (const id of orderedItemIds) {
      if (!byId.has(id)) {
        throw new ValidationError(`Item ${id} does not belong to collection ${collectionId}`);
      }
    }
    orderedItemIds.forEach((id, idx) => {
      byId.get(id)!.position = idx;
    });
    return list.sort((a, b) => a.position - b.position);
  }

  async tombstoneVisitItems(cinemaVisitId: string): Promise<number> {
    let count = 0;
    for (const list of this.items.values()) {
      for (const item of list) {
        if (item.targetType === "CINEMA_VISIT" && item.cinemaVisitId === cinemaVisitId && !item.isTombstoned) {
          item.isTombstoned = true;
          count += 1;
        }
      }
    }
    return count;
  }

  async findMember(collectionId: string, userId: string): Promise<CollectionMember | null> {
    return (this.members.get(collectionId) ?? []).find((m) => m.userId === userId) ?? null;
  }

  async upsertMember(input: {
    collectionId: string;
    userId: string;
    role: CollectionMemberRole;
    status: CollectionMemberStatus;
    invitedByUserId: string;
    now: Date;
  }): Promise<CollectionMember> {
    const list = this.members.get(input.collectionId) ?? [];
    const existing = list.find((m) => m.userId === input.userId);
    const account = await this.userRepo.findAccountById(input.userId);
    if (existing) {
      existing.role = input.role;
      existing.status = input.status;
      existing.updatedAt = input.now;
      return existing;
    }
    const created: CollectionMember = {
      id: randomUUID(),
      collectionId: input.collectionId,
      userId: input.userId,
      role: input.role,
      status: input.status,
      invitedByUserId: input.invitedByUserId,
      createdAt: input.now,
      updatedAt: input.now,
      username: account?.profile.username,
      displayName: account?.profile.displayName,
    };
    list.push(created);
    this.members.set(input.collectionId, list);
    return created;
  }

  async removeMember(collectionId: string, userId: string): Promise<boolean> {
    const list = this.members.get(collectionId) ?? [];
    const idx = list.findIndex((m) => m.userId === userId);
    if (idx < 0) return false;
    list.splice(idx, 1);
    return true;
  }
}
