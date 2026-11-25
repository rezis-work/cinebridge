import { Router } from "express";
import { z } from "zod";
import type { CommunityExpansionUseCase } from "@cinebridge/application";
import {
  ConfirmOutingRequestSchema,
  CreateClubDiscussionRequestSchema,
  CreateClubRequestSchema,
  CreateOutingPollRequestSchema,
  CreateOutingRequestSchema,
  RsvpOutingRequestSchema,
  VoteOutingPollRequestSchema,
} from "@cinebridge/contracts";
import type {
  createOptionalAuthMiddleware,
  createRequireAuthMiddleware,
} from "../middleware/auth.js";

const UuidParamSchema = z.string().uuid();

export interface CommunityRouterDeps {
  requireAuth: ReturnType<typeof createRequireAuthMiddleware>;
  optionalAuth: ReturnType<typeof createOptionalAuthMiddleware>;
  communityUseCase: CommunityExpansionUseCase;
}

export function createCommunityRouter(deps: CommunityRouterDeps): Router {
  const router = Router();

  // ========================================================
  // Localization Metadata (EN + KA Georgian + Extensible Regions)
  // ========================================================

  router.get("/v1/locales", (_req, res) => {
    res.status(200).json({
      defaultLocale: "en",
      locales: [
        {
          code: "en",
          label: "English",
          nativeLabel: "English",
          defaultCountry: "US",
          defaultCurrency: "USD",
          defaultTimezone: "UTC",
        },
        {
          code: "ka",
          label: "Georgian",
          nativeLabel: "ქართული",
          defaultCountry: "GE",
          defaultCurrency: "GEL",
          defaultTimezone: "Asia/Tbilisi",
        },
      ],
    });
  });

  // ========================================================
  // Film Clubs & Scheduled Discussions
  // ========================================================

  router.get("/v1/clubs", deps.optionalAuth, async (req, res, next) => {
    try {
      const items = await deps.communityUseCase.listClubs(req.principal ?? null, 30);
      res.status(200).json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/clubs", deps.requireAuth, async (req, res, next) => {
    try {
      const body = CreateClubRequestSchema.parse(req.body);
      const club = await deps.communityUseCase.createClub(req.principal!, body);
      res.status(201).json(club);
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/clubs/:id", deps.optionalAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const club = await deps.communityUseCase.getClub(id, req.principal ?? null);
      res.status(200).json(club);
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/clubs/:id/join", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const club = await deps.communityUseCase.joinClub(req.principal!, id);
      res.status(200).json(club);
    } catch (err) {
      next(err);
    }
  });

  router.delete("/v1/clubs/:id/leave", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      await deps.communityUseCase.leaveClub(req.principal!, id);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/clubs/:id/discussions", deps.optionalAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const items = await deps.communityUseCase.listDiscussions(id, req.principal ?? null, 30);
      res.status(200).json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/clubs/:id/discussions", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const body = CreateClubDiscussionRequestSchema.parse(req.body);
      const discussion = await deps.communityUseCase.createDiscussion(req.principal!, id, body);
      res.status(201).json(discussion);
    } catch (err) {
      next(err);
    }
  });

  // ========================================================
  // Movie Night Outing Planner, Polls & RSVPs
  // ========================================================

  router.get("/v1/outings", deps.requireAuth, async (req, res, next) => {
    try {
      const items = await deps.communityUseCase.listMyOutings(req.principal!, 30);
      res.status(200).json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/outings", deps.requireAuth, async (req, res, next) => {
    try {
      const body = CreateOutingRequestSchema.parse(req.body);
      const outing = await deps.communityUseCase.createOuting(req.principal!, body);
      res.status(201).json(outing);
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/outings/:id", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const outing = await deps.communityUseCase.getOuting(req.principal!, id);
      res.status(200).json(outing);
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/outings/:id/rsvp", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const body = RsvpOutingRequestSchema.parse(req.body);
      const member = await deps.communityUseCase.rsvpOuting(req.principal!, id, body);
      res.status(200).json(member);
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/outings/:id/confirm", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const body = ConfirmOutingRequestSchema.parse(req.body);
      const outing = await deps.communityUseCase.confirmOuting(req.principal!, id, body);
      res.status(200).json(outing);
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/outings/:id/polls", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const body = CreateOutingPollRequestSchema.parse(req.body);
      const poll = await deps.communityUseCase.createOutingPoll(req.principal!, id, body);
      res.status(201).json(poll);
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/outings/:id/polls/:pollId/vote", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const pollId = UuidParamSchema.parse(req.params.pollId);
      const { optionIndex } = VoteOutingPollRequestSchema.parse(req.body);
      const poll = await deps.communityUseCase.voteOutingPoll(
        req.principal!,
        id,
        pollId,
        optionIndex,
      );
      res.status(200).json(poll);
    } catch (err) {
      next(err);
    }
  });

  // ========================================================
  // Optional Bilingual Milestones & Badges
  // ========================================================

  router.get("/v1/me/milestones", deps.requireAuth, async (req, res, next) => {
    try {
      const summary = await deps.communityUseCase.getMyMilestones(req.principal!);
      res.status(200).json(summary);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
