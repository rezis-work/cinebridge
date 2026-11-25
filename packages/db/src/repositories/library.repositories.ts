import { inject, injectable } from "inversify";
import { Prisma, type PrismaClient } from "@prisma/client";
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
  type ChallengeConfig,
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
  type TitleSummary,
  type WatchEntry,
  type WatchHistoryStats,
  type WatchStatus,
} from "@cinebridge/domain";
import { DB_TYPES } from "../client.js";

type IncludedTitle = Prisma.TitleGetPayload<{
  include: {
    genres: { include: { genre: true } };
    mediaAssets: true;
  };
}>;

function mapIncludedTitle(row: IncludedTitle | null): TitleSummary | undefined {
  if (!row) return undefined;
  return {
    id: row.id,
    type: row.type,
    canonicalTitle: row.canonicalTitle,
    originalTitle: row.originalTitle,
    slug: row.slug,
    overview: row.overview,
    releaseYear: row.releaseYear,
    releaseDate: row.releaseDate,
    runtimeMinutes: row.runtimeMinutes,
    status: row.status,
    originalLanguage: row.originalLanguage,
    originCountries: row.originCountries,
    aliases: row.aliases,
    popularityScore: row.popularityScore,
    seriesStatus: row.seriesStatus,
    networkName: row.networkName,
    isTombstoned: row.isTombstoned,
    tombstonedAt: row.tombstonedAt,
    tombstoneReason: row.tombstoneReason,
    mergedIntoTitleId: row.mergedIntoTitleId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    genres: row.genres.map((g) => ({
      id: g.genre.id,
      slug: g.genre.slug,
      name: g.genre.name,
    })),
    posterUrl: row.mediaAssets.find((m) => m.kind === "POSTER")?.sourceUrl ?? null,
    backdropUrl: row.mediaAssets.find((m) => m.kind === "BACKDROP")?.sourceUrl ?? null,
    attributions: [...new Set(row.mediaAssets.map((m) => m.attributionText))],
  };
}

function mapCollection(row: Prisma.CollectionGetPayload<object>): Collection {
  return {
    id: row.id,
    ownerId: row.ownerId,
    name: row.name,
    description: row.description,
    type: row.type,
    visibility: row.visibility,
    coverAssetKey: row.coverAssetKey,
    theme: row.theme,
    tags: row.tags,
    sortMode: row.sortMode,
    isPinned: row.isPinned,
    isArchived: row.isArchived,
    shareTokenHash: row.shareTokenHash,
    smartFilter: (row.smartFilter as SmartCollectionFilter | null) ?? null,
    challengeConfig: (row.challengeConfig as ChallengeConfig | null) ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

@injectable()
export class PrismaPersonalLibraryRepository implements PersonalLibraryRepository {
  constructor(@inject(DB_TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  async upsertWatchEntry(input: UpsertWatchEntryData, _now: Date): Promise<WatchEntry> {
    const row = await this.prisma.watchEntry.upsert({
      where: {
        userId_titleId: {
          userId: input.userId,
          titleId: input.titleId,
        },
      },
      update: {
        status: input.status,
        ...(input.isFavorite !== undefined ? { isFavorite: input.isFavorite } : {}),
        ...(input.rewatchCount !== undefined ? { rewatchCount: input.rewatchCount } : {}),
        ...(input.watchedAt !== undefined ? { watchedAt: input.watchedAt } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
      create: {
        userId: input.userId,
        titleId: input.titleId,
        status: input.status,
        isFavorite: input.isFavorite ?? false,
        rewatchCount: input.rewatchCount ?? 0,
        watchedAt: input.watchedAt ?? null,
        notes: input.notes ?? null,
      },
      include: {
        title: { include: { genres: { include: { genre: true } }, mediaAssets: true } },
      },
    });

    const rating = await this.prisma.rating.findUnique({
      where: { userId_titleId: { userId: input.userId, titleId: input.titleId } },
      select: { score: true },
    });

    return {
      id: row.id,
      userId: row.userId,
      titleId: row.titleId,
      status: row.status,
      isFavorite: row.isFavorite,
      rewatchCount: row.rewatchCount,
      watchedAt: row.watchedAt,
      notes: row.notes,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      title: mapIncludedTitle(row.title),
      rating: rating?.score ?? null,
    };
  }

  async deleteWatchEntry(userId: string, titleId: string): Promise<boolean> {
    const res = await this.prisma.watchEntry.deleteMany({
      where: { userId, titleId },
    });
    return res.count > 0;
  }

  async listWatchEntries(params: ListWatchHistoryParams): Promise<{
    items: WatchEntry[];
    nextCursor: string | null;
  }> {
    const where: Prisma.WatchEntryWhereInput = {
      userId: params.userId,
      ...(params.status ? { status: params.status } : {}),
      ...(params.favoriteOnly ? { isFavorite: true } : {}),
      ...(params.year
        ? {
            watchedAt: {
              gte: new Date(Date.UTC(params.year, 0, 1)),
              lt: new Date(Date.UTC(params.year + 1, 0, 1)),
            },
          }
        : {}),
    };

    const offset = params.cursor ? Math.max(0, Number.parseInt(params.cursor, 10) || 0) : 0;
    const rows = await this.prisma.watchEntry.findMany({
      where,
      include: {
        title: { include: { genres: { include: { genre: true } }, mediaAssets: true } },
      },
      orderBy: [{ watchedAt: "desc" }, { updatedAt: "desc" }],
      skip: offset,
      take: params.limit + 1,
    });

    const hasMore = rows.length > params.limit;
    const page = rows.slice(0, params.limit);
    const ratingsMap = await this.getRatingsMapForUser(
      params.userId,
      page.map((r) => r.titleId),
    );

    return {
      items: page.map((row) => ({
        id: row.id,
        userId: row.userId,
        titleId: row.titleId,
        status: row.status,
        isFavorite: row.isFavorite,
        rewatchCount: row.rewatchCount,
        watchedAt: row.watchedAt,
        notes: row.notes,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        title: mapIncludedTitle(row.title),
        rating: ratingsMap.get(row.titleId) ?? null,
      })),
      nextCursor: hasMore ? String(offset + params.limit) : null,
    };
  }

  async listAllWatchEntriesForUser(userId: string): Promise<WatchEntry[]> {
    const [rows, ratingsMap] = await Promise.all([
      this.prisma.watchEntry.findMany({
        where: { userId },
        include: {
          title: { include: { genres: { include: { genre: true } }, mediaAssets: true } },
        },
        orderBy: [{ watchedAt: "desc" }, { updatedAt: "desc" }],
      }),
      this.getRatingsMapForUser(userId),
    ]);

    return rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      titleId: row.titleId,
      status: row.status,
      isFavorite: row.isFavorite,
      rewatchCount: row.rewatchCount,
      watchedAt: row.watchedAt,
      notes: row.notes,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      title: mapIncludedTitle(row.title),
      rating: ratingsMap.get(row.titleId) ?? null,
    }));
  }

  async upsertRating(userId: string, titleId: string, score: number, _now: Date): Promise<Rating> {
    return this.prisma.rating.upsert({
      where: { userId_titleId: { userId, titleId } },
      update: { score },
      create: { userId, titleId, score },
    });
  }

  async deleteRating(userId: string, titleId: string): Promise<boolean> {
    const res = await this.prisma.rating.deleteMany({
      where: { userId, titleId },
    });
    return res.count > 0;
  }

  async getRatingsMapForUser(userId: string, titleIds?: string[]): Promise<Map<string, number>> {
    const rows = await this.prisma.rating.findMany({
      where: {
        userId,
        ...(titleIds && titleIds.length > 0 ? { titleId: { in: titleIds } } : {}),
      },
      select: { titleId: true, score: true },
    });
    return new Map(rows.map((r) => [r.titleId, r.score]));
  }

  async checkInEpisode(
    userId: string,
    titleId: string,
    seasonId: string,
    episodeId: string,
    watchedAt: Date,
  ): Promise<EpisodeProgress> {
    return this.prisma.episodeProgress.upsert({
      where: { userId_episodeId: { userId, episodeId } },
      update: { watchedAt },
      create: { userId, titleId, seasonId, episodeId, watchedAt },
    });
  }

  async uncheckEpisode(userId: string, episodeId: string): Promise<boolean> {
    const res = await this.prisma.episodeProgress.deleteMany({
      where: { userId, episodeId },
    });
    return res.count > 0;
  }

  async getSeriesProgress(userId: string, titleId: string): Promise<SeriesProgressSummary | null> {
    const series = await this.prisma.title.findFirst({
      where: { id: titleId, type: "SERIES", isTombstoned: false },
      include: {
        episodes: {
          where: { isSpecial: false },
          include: { season: { select: { seasonNumber: true } } },
        },
      },
    });
    if (!series) return null;

    const watchedRows = await this.prisma.episodeProgress.findMany({
      where: { userId, titleId },
      select: { episodeId: true },
    });
    const watchedSet = new Set(watchedRows.map((w) => w.episodeId));

    const orderedEpisodes = [...series.episodes].sort(
      (a, b) => a.season.seasonNumber - b.season.seasonNumber || a.episodeNumber - b.episodeNumber,
    );
    const totalEpisodes = orderedEpisodes.length;
    const watchedCount = orderedEpisodes.filter((ep) => watchedSet.has(ep.id)).length;
    const nextEpisode = orderedEpisodes.find((ep) => !watchedSet.has(ep.id)) ?? null;

    return {
      seriesId: titleId,
      watchedEpisodes: watchedCount,
      totalEpisodes,
      percentComplete: totalEpisodes > 0 ? Math.round((watchedCount / totalEpisodes) * 100) : 0,
      completed: totalEpisodes > 0 && watchedCount >= totalEpisodes,
      watchedEpisodeIds: [...watchedSet],
      nextEpisodeId: nextEpisode?.id ?? null,
    };
  }

  async getWatchHistoryStats(userId: string): Promise<WatchHistoryStats> {
    const [entries, ratings] = await Promise.all([
      this.listAllWatchEntriesForUser(userId),
      this.prisma.rating.findMany({ where: { userId }, select: { score: true } }),
    ]);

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

      for (const cc of entry.title?.originCountries ?? []) {
        countries.add(cc.toUpperCase());
      }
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
      ratings.length > 0
        ? Math.round((ratings.reduce((sum, r) => sum + r.score, 0) / ratings.length) * 100) / 100
        : null;

    const scoreBuckets = new Map<number, number>();
    for (let s = 0.5; s <= 5.0; s += 0.5) scoreBuckets.set(s, 0);
    for (const r of ratings) {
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
      ratedCount: ratings.length,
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
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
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
        const hasGenre = (entry.title?.genres ?? []).some((g) => g.slug === gSlug);
        if (!hasGenre) return false;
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
export class PrismaCollectionRepository implements CollectionRepository {
  constructor(@inject(DB_TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  async create(input: CreateCollectionData, _now: Date): Promise<Collection> {
    const row = await this.prisma.collection.create({
      data: {
        ownerId: input.ownerId,
        name: input.name,
        description: input.description,
        type: input.type,
        visibility: input.visibility,
        coverAssetKey: input.coverAssetKey,
        theme: input.theme,
        tags: input.tags,
        sortMode: input.sortMode,
        smartFilter: input.smartFilter
          ? (input.smartFilter as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        challengeConfig: input.challengeConfig
          ? (input.challengeConfig as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      },
    });
    return mapCollection(row);
  }

  async findById(collectionId: string): Promise<Collection | null> {
    const row = await this.prisma.collection.findUnique({ where: { id: collectionId } });
    return row ? mapCollection(row) : null;
  }

  async findByShareTokenHash(shareTokenHash: string): Promise<Collection | null> {
    const row = await this.prisma.collection.findUnique({ where: { shareTokenHash } });
    return row ? mapCollection(row) : null;
  }

  async getDetail(collectionId: string): Promise<CollectionDetail | null> {
    const row = await this.prisma.collection.findUnique({
      where: { id: collectionId },
      include: {
        items: {
          where: { isTombstoned: false },
          orderBy: { position: "asc" },
          include: {
            title: { include: { genres: { include: { genre: true } }, mediaAssets: true } },
          },
        },
        members: {
          include: {
            user: { include: { profile: true } },
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });
    if (!row) return null;

    const base = mapCollection(row);
    const items: CollectionItem[] = row.items.map((i) => ({
      id: i.id,
      collectionId: i.collectionId,
      targetType: i.targetType,
      titleId: i.titleId,
      cinemaVisitId: i.cinemaVisitId,
      position: i.position,
      note: i.note,
      addedByUserId: i.addedByUserId,
      addedAt: i.addedAt,
      isTombstoned: i.isTombstoned,
      title: mapIncludedTitle(i.title) ?? null,
    }));

    const members: CollectionMember[] = row.members.map((m) => ({
      id: m.id,
      collectionId: m.collectionId,
      userId: m.userId,
      role: m.role,
      status: m.status,
      invitedByUserId: m.invitedByUserId,
      createdAt: m.createdAt,
      updatedAt: m.updatedAt,
      username: m.user.profile?.username,
      displayName: m.user.profile?.displayName,
    }));

    return {
      ...base,
      items,
      members,
      itemCount: items.length,
      challengeProgress: null,
    };
  }

  async listForUser(params: {
    userId: string;
    type?: CollectionType;
    includeArchived?: boolean;
    limit: number;
  }): Promise<Array<Collection & { itemCount: number; previewPosters: string[] }>> {
    const rows = await this.prisma.collection.findMany({
      where: {
        ...(params.type ? { type: params.type } : {}),
        ...(params.includeArchived ? {} : { isArchived: false }),
        OR: [
          { ownerId: params.userId },
          {
            visibility: { not: "PRIVATE" },
            members: {
              some: { userId: params.userId, status: "ACCEPTED" },
            },
          },
        ],
      },
      include: {
        _count: { select: { items: { where: { isTombstoned: false } } } },
        items: {
          where: { isTombstoned: false, titleId: { not: null } },
          orderBy: { position: "asc" },
          take: 4,
          include: {
            title: { include: { mediaAssets: { where: { kind: "POSTER" }, take: 1 } } },
          },
        },
      },
      orderBy: [{ isPinned: "desc" }, { updatedAt: "desc" }],
      take: params.limit,
    });

    return rows.map((row) => ({
      ...mapCollection(row),
      itemCount: row._count.items,
      previewPosters: row.items
        .map((i) => i.title?.mediaAssets[0]?.sourceUrl ?? null)
        .filter((u): u is string => Boolean(u)),
    }));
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
    const offset = params.cursor ? Math.max(0, Number.parseInt(params.cursor, 10) || 0) : 0;
    const rows = await this.prisma.collection.findMany({
      where: {
        visibility: "PUBLIC",
        isArchived: false,
        ...(params.q
          ? {
              OR: [
                { name: { contains: params.q, mode: "insensitive" } },
                { description: { contains: params.q, mode: "insensitive" } },
              ],
            }
          : {}),
        ...(params.tag ? { tags: { has: params.tag.toLowerCase() } } : {}),
      },
      include: {
        _count: { select: { items: { where: { isTombstoned: false } } } },
        items: {
          where: { isTombstoned: false, titleId: { not: null } },
          orderBy: { position: "asc" },
          take: 4,
          include: {
            title: { include: { mediaAssets: { where: { kind: "POSTER" }, take: 1 } } },
          },
        },
      },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      skip: offset,
      take: params.limit + 1,
    });

    const hasMore = rows.length > params.limit;
    return {
      items: rows.slice(0, params.limit).map((r) => ({
        ...mapCollection(r),
        itemCount: r._count.items,
        previewPosters: r.items
          .map((i) => i.title?.mediaAssets[0]?.sourceUrl ?? null)
          .filter((u): u is string => Boolean(u)),
      })),
      nextCursor: hasMore ? String(offset + params.limit) : null,
    };
  }

  async update(collectionId: string, input: UpdateCollectionData, _now: Date): Promise<Collection> {
    const row = await this.prisma.collection.update({
      where: { id: collectionId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
        ...(input.coverAssetKey !== undefined ? { coverAssetKey: input.coverAssetKey } : {}),
        ...(input.theme !== undefined ? { theme: input.theme } : {}),
        ...(input.tags !== undefined ? { tags: input.tags } : {}),
        ...(input.sortMode !== undefined ? { sortMode: input.sortMode } : {}),
        ...(input.isPinned !== undefined ? { isPinned: input.isPinned } : {}),
        ...(input.isArchived !== undefined ? { isArchived: input.isArchived } : {}),
        ...(input.shareTokenHash !== undefined ? { shareTokenHash: input.shareTokenHash } : {}),
        ...(input.smartFilter !== undefined
          ? {
              smartFilter: input.smartFilter
                ? (input.smartFilter as unknown as Prisma.InputJsonValue)
                : Prisma.JsonNull,
            }
          : {}),
        ...(input.challengeConfig !== undefined
          ? {
              challengeConfig: input.challengeConfig
                ? (input.challengeConfig as unknown as Prisma.InputJsonValue)
                : Prisma.JsonNull,
            }
          : {}),
      },
    });
    return mapCollection(row);
  }

  async delete(collectionId: string): Promise<void> {
    await this.prisma.collection.delete({ where: { id: collectionId } });
  }

  async duplicate(sourceCollectionId: string, newOwnerId: string, _now: Date): Promise<Collection> {
    const source = await this.prisma.collection.findUnique({
      where: { id: sourceCollectionId },
      include: {
        items: {
          where: { isTombstoned: false },
          orderBy: { position: "asc" },
        },
      },
    });
    if (!source) throw new Error("Source collection not found");

    const created = await this.prisma.$transaction(async (tx) => {
      const copy = await tx.collection.create({
        data: {
          ownerId: newOwnerId,
          name: `${source.name} (Copy)`,
          description: source.description,
          type: source.type,
          visibility: "PRIVATE",
          theme: source.theme,
          tags: source.tags,
          sortMode: source.sortMode,
          smartFilter: source.smartFilter ?? Prisma.JsonNull,
          challengeConfig: source.challengeConfig ?? Prisma.JsonNull,
        },
      });

      const titleItems = source.items.filter((i) => i.targetType === "TITLE" && i.titleId);
      if (titleItems.length > 0) {
        await tx.collectionItem.createMany({
          data: titleItems.map((item, idx) => ({
            collectionId: copy.id,
            targetType: "TITLE",
            titleId: item.titleId,
            position: idx,
            note: item.note,
            addedByUserId: newOwnerId,
          })),
        });
      }
      return copy;
    });

    return mapCollection(created);
  }

  async addItem(input: AddCollectionItemData, _now: Date): Promise<CollectionItem> {
    if (input.targetType === "TITLE" && input.titleId) {
      const dup = await this.prisma.collectionItem.findFirst({
        where: {
          collectionId: input.collectionId,
          targetType: "TITLE",
          titleId: input.titleId,
          isTombstoned: false,
        },
      });
      if (dup) {
        throw new ConflictError("This title is already in the collection", "ITEM_ALREADY_EXISTS");
      }
    }

    if (input.targetType === "CINEMA_VISIT" && input.cinemaVisitId) {
      const dupVisit = await this.prisma.collectionItem.findFirst({
        where: {
          collectionId: input.collectionId,
          targetType: "CINEMA_VISIT",
          cinemaVisitId: input.cinemaVisitId,
          isTombstoned: false,
        },
      });
      if (dupVisit) {
        throw new ConflictError("This cinema visit is already in the collection", "ITEM_ALREADY_EXISTS");
      }
    }

    const agg = await this.prisma.collectionItem.aggregate({
      where: { collectionId: input.collectionId, isTombstoned: false },
      _max: { position: true },
    });
    const nextPos = (agg._max.position ?? -1) + 1;

    const row = await this.prisma.collectionItem.create({
      data: {
        collectionId: input.collectionId,
        targetType: input.targetType,
        titleId: input.titleId,
        cinemaVisitId: input.cinemaVisitId,
        position: nextPos,
        note: input.note,
        addedByUserId: input.addedByUserId,
      },
      include: {
        title: { include: { genres: { include: { genre: true } }, mediaAssets: true } },
      },
    });

    return {
      id: row.id,
      collectionId: row.collectionId,
      targetType: row.targetType,
      titleId: row.titleId,
      cinemaVisitId: row.cinemaVisitId,
      position: row.position,
      note: row.note,
      addedByUserId: row.addedByUserId,
      addedAt: row.addedAt,
      isTombstoned: row.isTombstoned,
      title: mapIncludedTitle(row.title) ?? null,
    };
  }

  async updateItemNote(
    collectionId: string,
    itemId: string,
    note: string | null,
  ): Promise<CollectionItem | null> {
    const existing = await this.prisma.collectionItem.findFirst({
      where: { id: itemId, collectionId, isTombstoned: false },
    });
    if (!existing) return null;

    const updated = await this.prisma.collectionItem.update({
      where: { id: itemId },
      data: { note },
      include: {
        title: { include: { genres: { include: { genre: true } }, mediaAssets: true } },
      },
    });

    return {
      id: updated.id,
      collectionId: updated.collectionId,
      targetType: updated.targetType,
      titleId: updated.titleId,
      cinemaVisitId: updated.cinemaVisitId,
      position: updated.position,
      note: updated.note,
      addedByUserId: updated.addedByUserId,
      addedAt: updated.addedAt,
      isTombstoned: updated.isTombstoned,
      title: mapIncludedTitle(updated.title) ?? null,
    };
  }

  async removeItem(collectionId: string, itemId: string): Promise<boolean> {
    const res = await this.prisma.collectionItem.deleteMany({
      where: { id: itemId, collectionId },
    });
    return res.count > 0;
  }

  async reorderItems(collectionId: string, orderedItemIds: string[]): Promise<CollectionItem[]> {
    const existingItems = await this.prisma.collectionItem.findMany({
      where: { collectionId, isTombstoned: false },
      select: { id: true },
    });
    const validIds = new Set(existingItems.map((i) => i.id));
    for (const id of orderedItemIds) {
      if (!validIds.has(id)) {
        throw new ValidationError(`Item ${id} does not belong to collection ${collectionId}`);
      }
    }

    await this.prisma.$transaction(
      orderedItemIds.map((id, idx) =>
        this.prisma.collectionItem.update({
          where: { id },
          data: { position: idx },
        }),
      ),
    );

    const rows = await this.prisma.collectionItem.findMany({
      where: { collectionId, isTombstoned: false },
      orderBy: { position: "asc" },
      include: {
        title: { include: { genres: { include: { genre: true } }, mediaAssets: true } },
      },
    });

    return rows.map((r) => ({
      id: r.id,
      collectionId: r.collectionId,
      targetType: r.targetType,
      titleId: r.titleId,
      cinemaVisitId: r.cinemaVisitId,
      position: r.position,
      note: r.note,
      addedByUserId: r.addedByUserId,
      addedAt: r.addedAt,
      isTombstoned: r.isTombstoned,
      title: mapIncludedTitle(r.title) ?? null,
    }));
  }

  async tombstoneVisitItems(cinemaVisitId: string): Promise<number> {
    const res = await this.prisma.collectionItem.updateMany({
      where: { cinemaVisitId, targetType: "CINEMA_VISIT", isTombstoned: false },
      data: { isTombstoned: true },
    });
    return res.count;
  }

  async findMember(collectionId: string, userId: string): Promise<CollectionMember | null> {
    const row = await this.prisma.collectionMember.findUnique({
      where: { collectionId_userId: { collectionId, userId } },
      include: { user: { include: { profile: true } } },
    });
    if (!row) return null;
    return {
      id: row.id,
      collectionId: row.collectionId,
      userId: row.userId,
      role: row.role,
      status: row.status,
      invitedByUserId: row.invitedByUserId,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      username: row.user.profile?.username,
      displayName: row.user.profile?.displayName,
    };
  }

  async upsertMember(input: {
    collectionId: string;
    userId: string;
    role: CollectionMemberRole;
    status: CollectionMemberStatus;
    invitedByUserId: string;
    now: Date;
  }): Promise<CollectionMember> {
    const row = await this.prisma.collectionMember.upsert({
      where: {
        collectionId_userId: {
          collectionId: input.collectionId,
          userId: input.userId,
        },
      },
      update: {
        role: input.role,
        status: input.status,
      },
      create: {
        collectionId: input.collectionId,
        userId: input.userId,
        role: input.role,
        status: input.status,
        invitedByUserId: input.invitedByUserId,
      },
      include: { user: { include: { profile: true } } },
    });

    return {
      id: row.id,
      collectionId: row.collectionId,
      userId: row.userId,
      role: row.role,
      status: row.status,
      invitedByUserId: row.invitedByUserId,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      username: row.user.profile?.username,
      displayName: row.user.profile?.displayName,
    };
  }

  async removeMember(collectionId: string, userId: string): Promise<boolean> {
    const res = await this.prisma.collectionMember.deleteMany({
      where: { collectionId, userId },
    });
    return res.count > 0;
  }
}
