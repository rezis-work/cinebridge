import { Router } from "express";
import { z } from "zod";
import type { CollectionUseCase, PersonalLibraryUseCase } from "@cinebridge/application";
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

export interface LibraryRouterDeps {
  requireAuth: ReturnType<typeof createRequireAuthMiddleware>;
  optionalAuth: ReturnType<typeof createOptionalAuthMiddleware>;
  personalLibraryUseCase: PersonalLibraryUseCase;
  collectionUseCase: CollectionUseCase;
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
