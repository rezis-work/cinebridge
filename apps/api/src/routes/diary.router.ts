import { Router } from "express";
import { z } from "zod";
import type { CinemaDiaryUseCase } from "@cinebridge/application";
import {
  CreateCinemaRequestSchema,
  CreateCinemaVisitRequestSchema,
  InviteVisitCompanionRequestSchema,
  ListCinemaVisitsQuerySchema,
  RespondVisitInviteRequestSchema,
  SearchCinemasQuerySchema,
  UpdateCinemaVisitRequestSchema,
  UpdateVisitMediaRequestSchema,
  UploadVisitMediaRequestSchema,
} from "@cinebridge/contracts";
import type {
  createOptionalAuthMiddleware,
  createRequireAuthMiddleware,
} from "../middleware/auth.js";

const UuidParamSchema = z.string().uuid();
const MediaVariantQuerySchema = z.object({
  variant: z.enum(["original", "sanitized", "thumbnail"]).default("sanitized"),
});

export interface DiaryRouterDeps {
  requireAuth: ReturnType<typeof createRequireAuthMiddleware>;
  optionalAuth: ReturnType<typeof createOptionalAuthMiddleware>;
  cinemaDiaryUseCase: CinemaDiaryUseCase;
}

export function createDiaryRouter(deps: DiaryRouterDeps): Router {
  const router = Router();

  // ========================================================
  // Cinema Venues
  // ========================================================

  router.get("/v1/cinemas", async (req, res, next) => {
    try {
      const query = SearchCinemasQuerySchema.parse(req.query);
      const items = await deps.cinemaDiaryUseCase.searchCinemas(query);
      res.status(200).json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/cinemas", deps.requireAuth, async (req, res, next) => {
    try {
      const body = CreateCinemaRequestSchema.parse(req.body);
      const created = await deps.cinemaDiaryUseCase.createCinema(req.principal!, body);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  // ========================================================
  // Cinema Visits CRUD, Timeline, Stats & Export
  // ========================================================

  router.get("/v1/cinema-visits", deps.requireAuth, async (req, res, next) => {
    try {
      const query = ListCinemaVisitsQuerySchema.parse(req.query);
      const page = await deps.cinemaDiaryUseCase.listMyVisits(req.principal!, query);
      res.status(200).json(page);
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/cinema-visits", deps.requireAuth, async (req, res, next) => {
    try {
      const body = CreateCinemaVisitRequestSchema.parse(req.body);
      const visit = await deps.cinemaDiaryUseCase.createVisit(req.principal!, body);
      res.status(201).json(visit);
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/cinema-visits/stats", deps.requireAuth, async (req, res, next) => {
    try {
      const stats = await deps.cinemaDiaryUseCase.getDiaryStats(req.principal!);
      res.status(200).json(stats);
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/cinema-visits/export", deps.requireAuth, async (req, res, next) => {
    try {
      const exported = await deps.cinemaDiaryUseCase.exportDiary(req.principal!);
      res.status(200).json(exported);
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/cinema-visits/:id", deps.optionalAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const result = await deps.cinemaDiaryUseCase.getVisit(req.principal ?? null, id);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.patch("/v1/cinema-visits/:id", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const body = UpdateCinemaVisitRequestSchema.parse(req.body);
      const updated = await deps.cinemaDiaryUseCase.updateVisit(req.principal!, id, body);
      res.status(200).json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.delete("/v1/cinema-visits/:id", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      await deps.cinemaDiaryUseCase.deleteVisit(req.principal!, id, req.requestId);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  // ========================================================
  // Visit Media Upload, Sanitization & Signed URLs
  // ========================================================

  router.post("/v1/cinema-visits/:id/media", deps.requireAuth, async (req, res, next) => {
    try {
      const visitId = UuidParamSchema.parse(req.params.id);
      const body = UploadVisitMediaRequestSchema.parse(req.body);
      const media = await deps.cinemaDiaryUseCase.uploadVisitMedia(
        req.principal!,
        visitId,
        body,
        req.requestId,
      );
      res.status(201).json(media);
    } catch (err) {
      next(err);
    }
  });

  router.patch("/v1/cinema-visits/:id/media/:mediaId", deps.requireAuth, async (req, res, next) => {
    try {
      const visitId = UuidParamSchema.parse(req.params.id);
      const mediaId = UuidParamSchema.parse(req.params.mediaId);
      const body = UpdateVisitMediaRequestSchema.parse(req.body);
      const updated = await deps.cinemaDiaryUseCase.updateVisitMedia(
        req.principal!,
        visitId,
        mediaId,
        body,
      );
      res.status(200).json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.delete(
    "/v1/cinema-visits/:id/media/:mediaId",
    deps.requireAuth,
    async (req, res, next) => {
      try {
        const visitId = UuidParamSchema.parse(req.params.id);
        const mediaId = UuidParamSchema.parse(req.params.mediaId);
        await deps.cinemaDiaryUseCase.deleteVisitMedia(req.principal!, visitId, mediaId);
        res.status(204).send();
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    "/v1/cinema-visits/:id/media/:mediaId/signed-url",
    deps.optionalAuth,
    async (req, res, next) => {
      try {
        const visitId = UuidParamSchema.parse(req.params.id);
        const mediaId = UuidParamSchema.parse(req.params.mediaId);
        const { variant } = MediaVariantQuerySchema.parse(req.query);
        const result = await deps.cinemaDiaryUseCase.getSignedMediaUrl(
          req.principal ?? null,
          visitId,
          mediaId,
          variant,
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  // ========================================================
  // Companion Consent Invites
  // ========================================================

  router.post("/v1/cinema-visits/:id/invites", deps.requireAuth, async (req, res, next) => {
    try {
      const visitId = UuidParamSchema.parse(req.params.id);
      const body = InviteVisitCompanionRequestSchema.parse(req.body);
      const invite = await deps.cinemaDiaryUseCase.inviteCompanion(req.principal!, visitId, body);
      res.status(201).json(invite);
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/cinema-visits/:id/invites/respond", deps.requireAuth, async (req, res, next) => {
    try {
      const visitId = UuidParamSchema.parse(req.params.id);
      const body = RespondVisitInviteRequestSchema.parse(req.body);
      const invite = await deps.cinemaDiaryUseCase.respondToVisitInvite(
        req.principal!,
        visitId,
        body,
      );
      res.status(200).json(invite);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
