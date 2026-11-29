import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "@cinebridge/db";
import type {
  CollectionUseCase,
  PersonalLibraryUseCase,
  SearchCatalogUseCase,
} from "@cinebridge/application";
import {
  AddCollectionItemRequestSchema,
  CreateCollectionRequestSchema,
  InviteCollectionMemberRequestSchema,
  ListCollectionsQuerySchema,
  ListPublicCollectionsQuerySchema,
  ListWatchHistoryQuerySchema,
  ManualImportWatchHistoryRequestSchema,
  ReorderCollectionItemsRequestSchema,
  RespondCollectionInviteRequestSchema,
  UpdateCollectionItemRequestSchema,
  UpdateCollectionMemberRoleRequestSchema,
  UpdateCollectionRequestSchema,
  UpsertRatingRequestSchema,
  UpsertWatchEntryRequestSchema,
} from "@cinebridge/contracts";
import type { Collection, CollectionDetail, CollectionItem } from "@cinebridge/domain";
import type {
  createOptionalAuthMiddleware,
  createRequireAuthMiddleware,
} from "../middleware/auth.js";

const UuidParamSchema = z.string().uuid();

function mapCollectionSummary(
  col: Collection & { itemCount?: number; previewPosters?: string[] },
) {
  return {
    id: col.id,
    ownerId: col.ownerId,
    name: col.name,
    description: col.description,
    type: col.type,
    visibility: col.visibility,
    coverAssetKey: col.coverAssetKey,
    theme: col.theme,
    tags: col.tags,
    sortMode: col.sortMode,
    isPinned: col.isPinned,
    isArchived: col.isArchived,
    hasShareLink: Boolean(col.shareTokenHash),
    smartFilter: col.smartFilter,
    challengeConfig: col.challengeConfig,
    ...(col.itemCount !== undefined ? { itemCount: col.itemCount } : {}),
    previewPosters: col.previewPosters ?? [],
    createdAt: col.createdAt.toISOString(),
    updatedAt: col.updatedAt.toISOString(),
  };
}

function mapCollectionItem(item: CollectionItem) {
  return {
    id: item.id,
    collectionId: item.collectionId,
    targetType: item.targetType,
    titleId: item.titleId,
    cinemaVisitId: item.cinemaVisitId,
    position: item.position,
    note: item.note,
    addedByUserId: item.addedByUserId,
    addedAt: item.addedAt.toISOString(),
    ownerRating: item.ownerRating ?? null,
    title: item.title
      ? {
          id: item.title.id,
          type: item.title.type,
          canonicalTitle: item.title.canonicalTitle,
          slug: item.title.slug,
          releaseYear: item.title.releaseYear,
          runtimeMinutes: item.title.runtimeMinutes,
          posterUrl: item.title.posterUrl,
          originCountries: item.title.originCountries,
          genres: item.title.genres,
        }
      : null,
  };
}

function mapCollectionDetail(detail: CollectionDetail) {
  return {
    ...mapCollectionSummary(detail),
    itemCount: detail.itemCount,
    items: detail.items.map(mapCollectionItem),
    members: detail.members.map((m) => ({
      userId: m.userId,
      username: m.username ?? null,
      displayName: m.displayName ?? null,
      role: m.role,
      status: m.status,
      createdAt: m.createdAt.toISOString(),
    })),
    challengeProgress: detail.challengeProgress,
  };
}

const SmartImportEntrySchema = z.object({
  title: z.string().trim().min(1).max(260),
  releaseYear: z.coerce.number().int().min(1888).max(2100).optional(),
  imdbId: z.string().trim().max(32).optional(),
  rating: z.coerce.number().min(0.5).max(5).optional(),
  status: z
    .enum(["WATCHED", "WATCH_LATER", "WATCHING", "DROPPED", "REWATCH"])
    .default("WATCHED"),
  watchedAt: z.string().optional(),
  notes: z.string().max(1000).optional(),
});

const SmartImportRequestSchema = z.object({
  source: z.enum(["LETTERBOXD", "IMDB", "TRAKT", "CUSTOM"]).default("LETTERBOXD"),
  entries: z.array(SmartImportEntrySchema).min(1).max(250),
});

function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export interface LibraryRouterDeps {
  requireAuth: ReturnType<typeof createRequireAuthMiddleware>;
  optionalAuth: ReturnType<typeof createOptionalAuthMiddleware>;
  personalLibraryUseCase: PersonalLibraryUseCase;
  collectionUseCase: CollectionUseCase;
  prisma?: PrismaClient;
  searchCatalogUseCase?: SearchCatalogUseCase;
}

export function createLibraryRouter(deps: LibraryRouterDeps): Router {
  const router = Router();

  // ========================================================
  // Personal Watch History, Ratings & Series Progress
  // ========================================================

  router.get("/v1/me/watch-history", deps.requireAuth, async (req, res, next) => {
    try {
      const query = ListWatchHistoryQuerySchema.parse(req.query);
      const page = await deps.personalLibraryUseCase.listWatchHistory(req.principal!, query);
      res.status(200).json({
        items: page.items.map((entry) => ({
          id: entry.id,
          titleId: entry.titleId,
          status: entry.status,
          isFavorite: entry.isFavorite,
          rewatchCount: entry.rewatchCount,
          watchedAt: entry.watchedAt ? entry.watchedAt.toISOString() : null,
          notes: entry.notes,
          rating: entry.rating ?? null,
          title: entry.title
            ? {
                id: entry.title.id,
                type: entry.title.type,
                canonicalTitle: entry.title.canonicalTitle,
                releaseYear: entry.title.releaseYear,
                runtimeMinutes: entry.title.runtimeMinutes,
                originalLanguage: entry.title.originalLanguage,
                posterUrl: entry.title.posterUrl,
                genres: entry.title.genres,
              }
            : null,
          updatedAt: entry.updatedAt.toISOString(),
        })),
        nextCursor: page.nextCursor,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/me/watch-history/stats", deps.requireAuth, async (req, res, next) => {
    try {
      const stats = await deps.personalLibraryUseCase.getWatchHistoryStats(req.principal!);
      res.status(200).json(stats);
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/me/watch-history/export", deps.requireAuth, async (req, res, next) => {
    try {
      const data = await deps.personalLibraryUseCase.exportWatchHistory(req.principal!);
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/me/watch-history/import", deps.requireAuth, async (req, res, next) => {
    try {
      const body = ManualImportWatchHistoryRequestSchema.parse(req.body);
      const result = await deps.personalLibraryUseCase.importWatchHistory(
        req.principal!,
        body.entries,
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/me/watch-history/smart-import", deps.requireAuth, async (req, res, next) => {
    try {
      const body = SmartImportRequestSchema.parse(req.body);
      const userId = req.principal!.userId;

      if (!deps.prisma) {
        res.status(503).json({ code: "IMPORT_UNAVAILABLE", message: "Database unavailable" });
        return;
      }

      // Deduplicate incoming entries by normalized title + year (preferring WATCHED over WATCH_LATER and keeping ratings)
      const dedupedMap = new Map<string, z.infer<typeof SmartImportEntrySchema>>();
      for (const entry of body.entries) {
        const key = entry.imdbId
          ? `imdb:${entry.imdbId.toLowerCase()}`
          : `${normalizeTitleKey(entry.title)}::${entry.releaseYear ?? ""}`;
        const existing = dedupedMap.get(key);
        if (!existing) {
          dedupedMap.set(key, entry);
        } else {
          dedupedMap.set(key, {
            ...existing,
            status:
              existing.status === "WATCHED" || entry.status === "WATCHED"
                ? "WATCHED"
                : entry.status,
            rating: entry.rating ?? existing.rating,
            watchedAt: entry.watchedAt ?? existing.watchedAt,
            notes: entry.notes ?? existing.notes,
            imdbId: entry.imdbId ?? existing.imdbId,
            releaseYear: entry.releaseYear ?? existing.releaseYear,
          });
        }
      }
      const entries = Array.from(dedupedMap.values());

      // Step 1: Match by IMDb ID in ExternalIdentifier
      const imdbIds = entries
        .map((e) => e.imdbId?.trim())
        .filter((id): id is string => Boolean(id && id.startsWith("tt")));

      const imdbMatchMap = new Map<string, string>();
      if (imdbIds.length > 0) {
        const extMatches = await deps.prisma.externalIdentifier.findMany({
          where: {
            entityType: "TITLE",
            externalId: { in: imdbIds },
          },
          select: { externalId: true, canonicalEntityId: true },
        });
        for (const ext of extMatches) {
          imdbMatchMap.set(ext.externalId.toLowerCase(), ext.canonicalEntityId);
        }
      }

      // Step 2: Batch-match local catalog by canonical title (case-insensitive)
      const uniqueTitles = Array.from(new Set(entries.map((e) => e.title.trim())));
      const localCandidates = await deps.prisma.title.findMany({
        where: {
          isTombstoned: false,
          canonicalTitle: { in: uniqueTitles, mode: "insensitive" },
        },
        select: {
          id: true,
          canonicalTitle: true,
          releaseYear: true,
          popularityScore: true,
        },
      });

      const localByNorm = new Map<
        string,
        Array<{ id: string; releaseYear: number | null; popularityScore: number }>
      >();
      for (const t of localCandidates) {
        const k = normalizeTitleKey(t.canonicalTitle);
        const list = localByNorm.get(k) ?? [];
        list.push({
          id: t.id,
          releaseYear: t.releaseYear,
          popularityScore: t.popularityScore,
        });
        localByNorm.set(k, list);
      }

      const resolvedEntries: Array<{
        titleId: string;
        source: "local" | "tmdb";
        entry: z.infer<typeof SmartImportEntrySchema>;
      }> = [];
      const unmatchedForTmdb: Array<z.infer<typeof SmartImportEntrySchema>> = [];

      for (const entry of entries) {
        const imdbHit = entry.imdbId ? imdbMatchMap.get(entry.imdbId.toLowerCase()) : undefined;
        if (imdbHit) {
          resolvedEntries.push({ titleId: imdbHit, source: "local", entry });
          continue;
        }
        const norm = normalizeTitleKey(entry.title);
        const candidates = localByNorm.get(norm);
        if (candidates && candidates.length > 0) {
          const best =
            (entry.releaseYear
              ? candidates.find(
                  (c) =>
                    c.releaseYear !== null && Math.abs(c.releaseYear - entry.releaseYear!) <= 1,
                )
              : undefined) ??
            [...candidates].sort((a, b) => b.popularityScore - a.popularityScore)[0]!;
          resolvedEntries.push({ titleId: best.id, source: "local", entry });
          continue;
        }
        unmatchedForTmdb.push(entry);
      }

      // Step 3: Auto-import up to 24 unmatched titles live from TMDB via SearchCatalogUseCase
      const unmatchedTitles: string[] = [];
      let importedFromTmdb = 0;

      if (deps.searchCatalogUseCase && unmatchedForTmdb.length > 0) {
        const toLookup = unmatchedForTmdb.slice(0, 24);
        const overflow = unmatchedForTmdb.slice(24);
        for (const o of overflow) unmatchedTitles.push(o.title);

        const CHUNK = 4;
        for (let i = 0; i < toLookup.length; i += CHUNK) {
          const slice = toLookup.slice(i, i + CHUNK);
          const results = await Promise.all(
            slice.map(async (entry) => {
              try {
                const res = await deps.searchCatalogUseCase!.execute({
                  q: entry.title,
                  includeExternal: true,
                  limit: 3,
                });
                const normTarget = normalizeTitleKey(entry.title);
                const best =
                  res.items.find(
                    (it) =>
                      normalizeTitleKey(it.canonicalTitle) === normTarget &&
                      (!entry.releaseYear ||
                        !it.releaseYear ||
                        Math.abs(it.releaseYear - entry.releaseYear) <= 1),
                  ) ?? res.items[0];
                return best ? { entry, titleId: best.id } : { entry, titleId: null };
              } catch {
                return { entry, titleId: null };
              }
            }),
          );
          for (const r of results) {
            if (r.titleId) {
              resolvedEntries.push({ titleId: r.titleId, source: "tmdb", entry: r.entry });
              importedFromTmdb += 1;
            } else {
              unmatchedTitles.push(r.entry.title);
            }
          }
        }
      } else {
        for (const u of unmatchedForTmdb) unmatchedTitles.push(u.title);
      }

      // Step 4: Upsert WatchEntries & Ratings cleanly
      let importedCount = 0;
      let ratingsSaved = 0;
      const seenTitleIds = new Set<string>();

      for (const item of resolvedEntries) {
        if (seenTitleIds.has(item.titleId)) continue;
        seenTitleIds.add(item.titleId);

        let watchedDate: Date | null = null;
        if (item.entry.watchedAt) {
          const parsed = new Date(item.entry.watchedAt);
          if (!Number.isNaN(parsed.getTime())) watchedDate = parsed;
        } else if (item.entry.status === "WATCHED") {
          watchedDate = new Date();
        }

        await deps.prisma.watchEntry.upsert({
          where: { userId_titleId: { userId, titleId: item.titleId } },
          update: {
            status: item.entry.status,
            ...(watchedDate ? { watchedAt: watchedDate } : {}),
            ...(item.entry.notes ? { notes: item.entry.notes } : {}),
            ...(item.entry.rating && item.entry.rating >= 4.5 ? { isFavorite: true } : {}),
          },
          create: {
            userId,
            titleId: item.titleId,
            status: item.entry.status,
            watchedAt: watchedDate,
            notes: item.entry.notes ?? null,
            isFavorite: Boolean(item.entry.rating && item.entry.rating >= 4.5),
          },
        });
        importedCount += 1;

        if (typeof item.entry.rating === "number" && Number.isFinite(item.entry.rating)) {
          const snapped = Math.min(5, Math.max(0.5, Math.round(item.entry.rating * 2) / 2));
          await deps.prisma.rating.upsert({
            where: { userId_titleId: { userId, titleId: item.titleId } },
            update: { score: snapped },
            create: { userId, titleId: item.titleId, score: snapped },
          });
          ratingsSaved += 1;
        }
      }

      // Step 5: Build All-Time 4 suggestions from user's highest-rated titles
      const topRatings = await deps.prisma.rating.findMany({
        where: { userId },
        orderBy: [{ score: "desc" }, { updatedAt: "desc" }],
        take: 4,
        include: {
          title: {
            include: {
              mediaAssets: {
                where: { kind: "POSTER" },
                take: 1,
              },
            },
          },
        },
      });

      const suggestedAllTimeFour = topRatings.map((r) => ({
        id: r.title.id,
        canonicalTitle: r.title.canonicalTitle,
        releaseYear: r.title.releaseYear,
        posterUrl: r.title.mediaAssets[0]?.sourceUrl ?? null,
        score: r.score,
      }));

      res.status(200).json({
        source: body.source,
        totalSubmitted: entries.length,
        imported: importedCount,
        ratingsSaved,
        matchedLocal: resolvedEntries.filter((r) => r.source === "local").length,
        importedFromTmdb,
        skipped: unmatchedTitles.length,
        unmatchedTitles: unmatchedTitles.slice(0, 15),
        suggestedAllTimeFour,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/me/watch-history/:titleId", deps.requireAuth, async (req, res, next) => {
    try {
      const titleId = UuidParamSchema.parse(req.params.titleId);
      const state = await deps.personalLibraryUseCase.getTitlePersonalState(
        req.principal!,
        titleId,
      );
      res.status(200).json({
        titleId: state.titleId,
        watchEntry: state.watchEntry
          ? {
              id: state.watchEntry.id,
              titleId: state.watchEntry.titleId,
              status: state.watchEntry.status,
              isFavorite: state.watchEntry.isFavorite,
              rewatchCount: state.watchEntry.rewatchCount,
              watchedAt: state.watchEntry.watchedAt
                ? state.watchEntry.watchedAt.toISOString()
                : null,
              notes: state.watchEntry.notes,
              updatedAt: state.watchEntry.updatedAt.toISOString(),
            }
          : null,
        rating: state.rating,
      });
    } catch (err) {
      next(err);
    }
  });

  router.put("/v1/me/watch-history/:titleId", deps.requireAuth, async (req, res, next) => {
    try {
      const titleId = UuidParamSchema.parse(req.params.titleId);
      const body = UpsertWatchEntryRequestSchema.parse(req.body);
      const entry = await deps.personalLibraryUseCase.upsertWatchEntry(
        req.principal!,
        titleId,
        body,
      );
      res.status(200).json({
        id: entry.id,
        titleId: entry.titleId,
        status: entry.status,
        isFavorite: entry.isFavorite,
        rewatchCount: entry.rewatchCount,
        watchedAt: entry.watchedAt ? entry.watchedAt.toISOString() : null,
        notes: entry.notes,
        rating: entry.rating ?? null,
        updatedAt: entry.updatedAt.toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/v1/me/watch-history/:titleId", deps.requireAuth, async (req, res, next) => {
    try {
      const titleId = UuidParamSchema.parse(req.params.titleId);
      await deps.personalLibraryUseCase.deleteWatchEntry(req.principal!, titleId);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.put("/v1/me/ratings/:titleId", deps.requireAuth, async (req, res, next) => {
    try {
      const titleId = UuidParamSchema.parse(req.params.titleId);
      const body = UpsertRatingRequestSchema.parse(req.body);
      const rating = await deps.personalLibraryUseCase.upsertRating(
        req.principal!,
        titleId,
        body.score,
      );
      res.status(200).json({
        id: rating.id,
        titleId: rating.titleId,
        score: rating.score,
        updatedAt: rating.updatedAt.toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/v1/me/ratings/:titleId", deps.requireAuth, async (req, res, next) => {
    try {
      const titleId = UuidParamSchema.parse(req.params.titleId);
      await deps.personalLibraryUseCase.deleteRating(req.principal!, titleId);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/series/:id/progress", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const progress = await deps.personalLibraryUseCase.getSeriesProgress(req.principal!, id);
      res.status(200).json(progress);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/v1/series/:id/episodes/:episodeId/check-in",
    deps.requireAuth,
    async (req, res, next) => {
      try {
        const seriesId = UuidParamSchema.parse(req.params.id);
        const episodeId = UuidParamSchema.parse(req.params.episodeId);
        const progress = await deps.personalLibraryUseCase.checkInEpisode(
          req.principal!,
          seriesId,
          episodeId,
        );
        res.status(200).json(progress);
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    "/v1/series/:id/episodes/:episodeId/check-in",
    deps.requireAuth,
    async (req, res, next) => {
      try {
        const seriesId = UuidParamSchema.parse(req.params.id);
        const episodeId = UuidParamSchema.parse(req.params.episodeId);
        const progress = await deps.personalLibraryUseCase.uncheckEpisode(
          req.principal!,
          seriesId,
          episodeId,
        );
        res.status(200).json(progress);
      } catch (err) {
        next(err);
      }
    },
  );

  // ========================================================
  // First-Class Collections
  // ========================================================

  router.get("/v1/collections", deps.requireAuth, async (req, res, next) => {
    try {
      const query = ListCollectionsQuerySchema.parse(req.query);
      const list = await deps.collectionUseCase.listMyCollections(req.principal!, query);
      res.status(200).json({
        items: list.map(mapCollectionSummary),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/collections", deps.requireAuth, async (req, res, next) => {
    try {
      const body = CreateCollectionRequestSchema.parse(req.body);
      const created = await deps.collectionUseCase.createCollection(req.principal!, body);
      res.status(201).json(mapCollectionSummary(created));
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/collections/public", async (req, res, next) => {
    try {
      const query = ListPublicCollectionsQuerySchema.parse(req.query);
      const page = await deps.collectionUseCase.listPublicCollections(query);
      res.status(200).json({
        items: page.items.map(mapCollectionSummary),
        nextCursor: page.nextCursor,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/collections/shared/:token", deps.optionalAuth, async (req, res, next) => {
    try {
      const detail = await deps.collectionUseCase.getCollectionByShareToken(
        req.principal ?? null,
        req.params.token ?? "",
      );
      res.status(200).json(mapCollectionDetail(detail));
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/collections/:id", deps.optionalAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const shareToken = typeof req.query.shareToken === "string" ? req.query.shareToken : undefined;
      const detail = await deps.collectionUseCase.getCollection(
        req.principal ?? null,
        id,
        shareToken,
      );
      res.status(200).json(mapCollectionDetail(detail));
    } catch (err) {
      next(err);
    }
  });

  router.patch("/v1/collections/:id", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const body = UpdateCollectionRequestSchema.parse(req.body);
      const updated = await deps.collectionUseCase.updateCollection(
        req.principal!,
        id,
        body,
        req.requestId,
      );
      res.status(200).json(mapCollectionSummary(updated));
    } catch (err) {
      next(err);
    }
  });

  router.delete("/v1/collections/:id", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      await deps.collectionUseCase.deleteCollection(req.principal!, id);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/collections/:id/duplicate", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const copy = await deps.collectionUseCase.duplicateCollection(req.principal!, id);
      res.status(201).json(mapCollectionSummary(copy));
    } catch (err) {
      next(err);
    }
  });

  // Collection items
  router.post("/v1/collections/:id/items", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const body = AddCollectionItemRequestSchema.parse(req.body);
      const item = await deps.collectionUseCase.addItem(req.principal!, id, body);
      res.status(201).json(mapCollectionItem(item));
    } catch (err) {
      next(err);
    }
  });

  router.put("/v1/collections/:id/items/reorder", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const body = ReorderCollectionItemsRequestSchema.parse(req.body);
      const items = await deps.collectionUseCase.reorderItems(req.principal!, id, body.itemIds);
      res.status(200).json({ items: items.map(mapCollectionItem) });
    } catch (err) {
      next(err);
    }
  });

  router.patch("/v1/collections/:id/items/:itemId", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const itemId = UuidParamSchema.parse(req.params.itemId);
      const body = UpdateCollectionItemRequestSchema.parse(req.body);
      const item = await deps.collectionUseCase.updateItemNote(
        req.principal!,
        id,
        itemId,
        body.note,
      );
      res.status(200).json(mapCollectionItem(item));
    } catch (err) {
      next(err);
    }
  });

  router.delete("/v1/collections/:id/items/:itemId", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const itemId = UuidParamSchema.parse(req.params.itemId);
      await deps.collectionUseCase.removeItem(req.principal!, id, itemId);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  // Share links
  router.post("/v1/collections/:id/share-link", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const result = await deps.collectionUseCase.generateShareLink(
        req.principal!,
        id,
        req.requestId,
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.delete("/v1/collections/:id/share-link", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      await deps.collectionUseCase.revokeShareLink(req.principal!, id, req.requestId);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  // Collaborators
  router.post("/v1/collections/:id/members", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const body = InviteCollectionMemberRequestSchema.parse(req.body);
      const member = await deps.collectionUseCase.inviteMember(req.principal!, id, body);
      res.status(201).json({
        userId: member.userId,
        username: member.username ?? null,
        displayName: member.displayName ?? null,
        role: member.role,
        status: member.status,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/collections/:id/members/respond", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const body = RespondCollectionInviteRequestSchema.parse(req.body);
      const member = await deps.collectionUseCase.respondToInvite(
        req.principal!,
        id,
        body.accept,
      );
      res.status(200).json({
        userId: member.userId,
        role: member.role,
        status: member.status,
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    "/v1/collections/:id/members/:memberUserId",
    deps.requireAuth,
    async (req, res, next) => {
      try {
        const id = UuidParamSchema.parse(req.params.id);
        const memberUserId = UuidParamSchema.parse(req.params.memberUserId);
        const body = UpdateCollectionMemberRoleRequestSchema.parse(req.body);
        const member = await deps.collectionUseCase.updateMemberRole(
          req.principal!,
          id,
          memberUserId,
          body.role,
        );
        res.status(200).json({
          userId: member.userId,
          role: member.role,
          status: member.status,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    "/v1/collections/:id/members/:memberUserId",
    deps.requireAuth,
    async (req, res, next) => {
      try {
        const id = UuidParamSchema.parse(req.params.id);
        const memberUserId = UuidParamSchema.parse(req.params.memberUserId);
        await deps.collectionUseCase.removeMember(req.principal!, id, memberUserId);
        res.status(204).send();
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
