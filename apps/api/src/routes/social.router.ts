import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "@cinebridge/db";
import type { ModerationUseCase, SocialUseCase } from "@cinebridge/application";
import {
  AppealReportRequestSchema,
  CreateCommentRequestSchema,
  CreatePostRequestSchema,
  CreateReportRequestSchema,
  FeedQuerySchema,
  ListTitleReviewsQuerySchema,
  ResolveModerationReportRequestSchema,
  ToggleReactionRequestSchema,
  UpsertReviewRequestSchema,
} from "@cinebridge/contracts";
import type {
  createOptionalAuthMiddleware,
  createRequireAuthMiddleware,
} from "../middleware/auth.js";

const UuidParamSchema = z.string().uuid();
const UsernameParamSchema = z.string().trim().min(1).max(40);
const LimitQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export interface SocialRouterDeps {
  requireAuth: ReturnType<typeof createRequireAuthMiddleware>;
  optionalAuth: ReturnType<typeof createOptionalAuthMiddleware>;
  socialUseCase: SocialUseCase;
  moderationUseCase: ModerationUseCase;
  prisma?: PrismaClient;
}

export function createSocialRouter(deps: SocialRouterDeps): Router {
  const router = Router();

  // ========================================================
  // Social Profiles & Graph (Follow, Mute, Block)
  // Note: Direct Messages intentionally NOT enabled until abuse controls mature.
  // ========================================================

  router.get("/v1/social/profiles/:username", deps.optionalAuth, async (req, res, next) => {
    try {
      const username = UsernameParamSchema.parse(req.params.username);
      const profile = await deps.socialUseCase.getPublicProfile(username, req.principal ?? null);
      res.status(200).json(profile);
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/social/profiles/:username/showcase", deps.optionalAuth, async (req, res, next) => {
    try {
      const username = UsernameParamSchema.parse(req.params.username);
      const showcase = await deps.socialUseCase.getPublicProfileShowcase(
        username,
        req.principal ?? null,
      );
      if (deps.prisma && showcase.profile?.userId) {
        try {
          const [
            picksCount,
            dailySolvedCount,
            bracketsCount,
            watchedCountryRows,
            connectionSolves,
            bestBingoCard,
          ] = await Promise.all([
            deps.prisma.predictionPick.count({
              where: { userId: showcase.profile.userId },
            }),
            deps.prisma.dailyChallengeAttempt.count({
              where: { userId: showcase.profile.userId, solved: true },
            }),
            deps.prisma.bracketTournament.count({
              where: { creatorUserId: showcase.profile.userId },
            }),
            deps.prisma.watchEntry.findMany({
              where: {
                userId: showcase.profile.userId,
                status: { in: ["WATCHED", "REWATCH", "WATCHING"] },
              },
              select: { title: { select: { originCountries: true } } },
              take: 300,
            }),
            deps.prisma.connectionChallengeSolve.count({
              where: { userId: showcase.profile.userId },
            }),
            deps.prisma.cinemaBingoCard.findFirst({
              where: { userId: showcase.profile.userId, bingoLines: { gte: 1 } },
              orderBy: [{ isBlackout: "desc" }, { bingoLines: "desc" }],
              select: { bingoLines: true, isBlackout: true, completedCount: true },
            }),
          ]);
          const exploredCountries = new Set<string>();
          for (const row of watchedCountryRows) {
            for (const c of row.title.originCountries) {
              const code = c.trim().toUpperCase();
              if (/^[A-Z]{2}$/.test(code)) exploredCountries.add(code);
            }
          }
          if (Array.isArray(showcase.passport?.earnedBadges)) {
            const extraBadges: Array<{ code: string; titleEn: string; descriptionEn: string }> = [];
            if (
              bestBingoCard &&
              !showcase.passport.earnedBadges.some((b) => b.code === "BINGO_CHAMPION")
            ) {
              const bingoTitle = bestBingoCard.isBlackout
                ? "Bingo Blackout Legend"
                : bestBingoCard.bingoLines >= 3
                  ? "Bingo Champion"
                  : "Cinema Bingo Winner";
              extraBadges.push({
                code: "BINGO_CHAMPION",
                titleEn: bingoTitle,
                descriptionEn: `Completed ${bestBingoCard.bingoLines} Bingo ${bestBingoCard.bingoLines === 1 ? "line" : "lines"} (${bestBingoCard.completedCount}/25 squares)`,
              });
            }
            if (
              connectionSolves >= 1 &&
              !showcase.passport.earnedBadges.some((b) => b.code === "CINEMA_CONNECTOR")
            ) {
              extraBadges.push({
                code: "CINEMA_CONNECTOR",
                titleEn: connectionSolves >= 5 ? "Six Degrees Master" : "Cinema Connector",
                descriptionEn: `Solved ${connectionSolves} Six Degrees of Cinema path ${connectionSolves === 1 ? "challenge" : "challenges"}`,
              });
            }
            if (
              exploredCountries.size >= 5 &&
              !showcase.passport.earnedBadges.some((b) => b.code === "WORLD_ATLAS_EXPLORER")
            ) {
              const atlasTitle =
                exploredCountries.size >= 25
                  ? "Cinema Cartographer"
                  : exploredCountries.size >= 12
                    ? "Global Cinephile"
                    : "World Cinema Explorer";
              extraBadges.push({
                code: "WORLD_ATLAS_EXPLORER",
                titleEn: atlasTitle,
                descriptionEn: `Watched films from ${exploredCountries.size} countries on World Cinema Atlas`,
              });
            }
            if (
              bracketsCount >= 1 &&
              !showcase.passport.earnedBadges.some((b) => b.code === "TOURNAMENT_CURATOR")
            ) {
              extraBadges.push({
                code: "TOURNAMENT_CURATOR",
                titleEn: bracketsCount >= 5 ? "Bracket Grandmaster" : "Tournament Curator",
                descriptionEn: `Crowned ${bracketsCount} CineBracket movie ${bracketsCount === 1 ? "champion" : "champions"}`,
              });
            }
            if (
              dailySolvedCount >= 1 &&
              !showcase.passport.earnedBadges.some((b) => b.code === "DAILY_CINEPHILE")
            ) {
              extraBadges.push({
                code: "DAILY_CINEPHILE",
                titleEn: dailySolvedCount >= 5 ? "CineDaily Master" : "Daily Cinephile",
                descriptionEn: `Solved ${dailySolvedCount} CineBridge Daily mystery ${dailySolvedCount === 1 ? "film" : "films"}`,
              });
            }
            if (
              picksCount >= 3 &&
              !showcase.passport.earnedBadges.some((b) => b.code === "PREDICTION_LEAGUE")
            ) {
              const titleEn =
                picksCount >= 7
                  ? "2026 Grand Oracle"
                  : picksCount >= 5
                    ? "2026 Awards Insider"
                    : "2026 Prediction League";
              extraBadges.push({
                code: "PREDICTION_LEAGUE",
                titleEn,
                descriptionEn: `Locked in ${picksCount} seasonal Awards & Box Office predictions`,
              });
            }
            if (extraBadges.length > 0) {
              showcase.passport.earnedBadges = [
                ...extraBadges,
                ...showcase.passport.earnedBadges,
              ].slice(0, 6);
            }
          }
        } catch {
          // Non-fatal: badge enrichment is best-effort
        }
      }
      res.status(200).json(showcase);
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/social/profiles/:username/followers", deps.optionalAuth, async (req, res, next) => {
    try {
      const username = UsernameParamSchema.parse(req.params.username);
      const { limit } = LimitQuerySchema.parse(req.query);
      const items = await deps.socialUseCase.listProfileFollowers(
        username,
        req.principal ?? null,
        limit,
      );
      res.status(200).json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/social/profiles/:username/following", deps.optionalAuth, async (req, res, next) => {
    try {
      const username = UsernameParamSchema.parse(req.params.username);
      const { limit } = LimitQuerySchema.parse(req.query);
      const items = await deps.socialUseCase.listProfileFollowing(
        username,
        req.principal ?? null,
        limit,
      );
      res.status(200).json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/social/follow/:userId", deps.requireAuth, async (req, res, next) => {
    try {
      const targetUserId = UuidParamSchema.parse(req.params.userId);
      await deps.socialUseCase.followUser(req.principal!, targetUserId);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.delete("/v1/social/follow/:userId", deps.requireAuth, async (req, res, next) => {
    try {
      const targetUserId = UuidParamSchema.parse(req.params.userId);
      await deps.socialUseCase.unfollowUser(req.principal!, targetUserId);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/social/mute/:userId", deps.requireAuth, async (req, res, next) => {
    try {
      const targetUserId = UuidParamSchema.parse(req.params.userId);
      await deps.socialUseCase.muteUser(req.principal!, targetUserId);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.delete("/v1/social/mute/:userId", deps.requireAuth, async (req, res, next) => {
    try {
      const targetUserId = UuidParamSchema.parse(req.params.userId);
      await deps.socialUseCase.unmuteUser(req.principal!, targetUserId);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/social/block/:userId", deps.requireAuth, async (req, res, next) => {
    try {
      const targetUserId = UuidParamSchema.parse(req.params.userId);
      await deps.socialUseCase.blockUser(req.principal!, targetUserId);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.delete("/v1/social/block/:userId", deps.requireAuth, async (req, res, next) => {
    try {
      const targetUserId = UuidParamSchema.parse(req.params.userId);
      await deps.socialUseCase.unblockUser(req.principal!, targetUserId);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  // ========================================================
  // Title Reviews & Platform Aggregate Rating
  // ========================================================

  router.get("/v1/social/titles/:titleId/reviews", deps.optionalAuth, async (req, res, next) => {
    try {
      const titleId = UuidParamSchema.parse(req.params.titleId);
      const query = ListTitleReviewsQuerySchema.parse(req.query);
      const result = await deps.socialUseCase.listTitleReviews(
        titleId,
        query,
        req.principal ?? null,
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.put("/v1/social/titles/:titleId/reviews", deps.requireAuth, async (req, res, next) => {
    try {
      const titleId = UuidParamSchema.parse(req.params.titleId);
      const body = UpsertReviewRequestSchema.parse(req.body);
      const review = await deps.socialUseCase.upsertReview(req.principal!, titleId, body);
      res.status(200).json(review);
    } catch (err) {
      next(err);
    }
  });

  router.delete("/v1/social/titles/:titleId/reviews", deps.requireAuth, async (req, res, next) => {
    try {
      const titleId = UuidParamSchema.parse(req.params.titleId);
      await deps.socialUseCase.deleteReview(req.principal!, titleId);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  // ========================================================
  // Community Feed, Posts, Comments & Reactions
  // ========================================================

  router.get("/v1/social/feed", deps.optionalAuth, async (req, res, next) => {
    try {
      const query = FeedQuerySchema.parse(req.query);
      const feed = await deps.socialUseCase.getFeed(req.principal ?? null, query);
      res.status(200).json(feed);
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/social/posts", deps.requireAuth, async (req, res, next) => {
    try {
      const body = CreatePostRequestSchema.parse(req.body);
      const post = await deps.socialUseCase.createPost(req.principal!, body);
      res.status(201).json(post);
    } catch (err) {
      next(err);
    }
  });

  router.delete("/v1/social/posts/:id", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      await deps.socialUseCase.deletePost(req.principal!, id);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/social/posts/:id/comments", deps.optionalAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const { limit } = LimitQuerySchema.parse(req.query);
      const items = await deps.socialUseCase.listPostComments(id, req.principal ?? null, limit);
      res.status(200).json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/social/posts/:id/comments", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const body = CreateCommentRequestSchema.parse(req.body);
      const comment = await deps.socialUseCase.addComment(req.principal!, id, body);
      res.status(201).json(comment);
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/social/reactions", deps.requireAuth, async (req, res, next) => {
    try {
      const body = ToggleReactionRequestSchema.parse(req.body);
      const reaction = await deps.socialUseCase.addReaction(req.principal!, body);
      res.status(201).json(reaction);
    } catch (err) {
      next(err);
    }
  });

  router.delete("/v1/social/reactions", deps.requireAuth, async (req, res, next) => {
    try {
      const body = ToggleReactionRequestSchema.parse(req.body);
      await deps.socialUseCase.removeReaction(req.principal!, body);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  // ========================================================
  // Notifications + SSE Stream
  // ========================================================

  router.get("/v1/social/notifications", deps.requireAuth, async (req, res, next) => {
    try {
      const { limit } = LimitQuerySchema.parse(req.query);
      const items = await deps.socialUseCase.listNotifications(req.principal!, limit);
      res.status(200).json({
        items,
        unreadCount: items.filter((n) => n.readAt === null).length,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/social/notifications/:id/read", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      await deps.socialUseCase.markNotificationRead(req.principal!, id);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/social/notifications/stream", deps.requireAuth, async (req, res, next) => {
    try {
      const notifications = await deps.socialUseCase.listNotifications(req.principal!, 30);
      const unreadCount = notifications.filter((n) => n.readAt === null).length;

      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.flushHeaders?.();

      const payload = JSON.stringify({
        type: "connected",
        unreadCount,
        latest: notifications.slice(0, 5),
      });
      res.write(`event: connected\ndata: ${payload}\n\n`);

      if (req.query.once === "true") {
        res.end();
        return;
      }

      const heartbeat = setInterval(() => {
        res.write(`: keepalive ${Date.now()}\n\n`);
      }, 25_000);

      req.on("close", () => {
        clearInterval(heartbeat);
      });
    } catch (err) {
      next(err);
    }
  });

  // ========================================================
  // Trust & Safety: Reports, Appeals & Moderation Queue
  // ========================================================

  router.post("/v1/social/reports", deps.requireAuth, async (req, res, next) => {
    try {
      const body = CreateReportRequestSchema.parse(req.body);
      const report = await deps.moderationUseCase.fileReport(req.principal!, body, req.requestId);
      res.status(201).json(report);
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/social/reports/:id/appeal", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const { appealNote } = AppealReportRequestSchema.parse(req.body);
      const updated = await deps.moderationUseCase.appealReport(
        req.principal!,
        id,
        appealNote,
        req.requestId,
      );
      res.status(200).json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/admin/moderation/reports", deps.requireAuth, async (req, res, next) => {
    try {
      const { limit } = LimitQuerySchema.parse(req.query);
      const items = await deps.moderationUseCase.listQueue(req.principal!, limit);
      res.status(200).json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/v1/admin/moderation/reports/:id/resolve",
    deps.requireAuth,
    async (req, res, next) => {
      try {
        const id = UuidParamSchema.parse(req.params.id);
        const body = ResolveModerationReportRequestSchema.parse(req.body);
        const result = await deps.moderationUseCase.resolveReport(
          req.principal!,
          id,
          body,
          req.requestId,
        );
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
