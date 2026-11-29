import { Router } from "express";
import { z } from "zod";
import type { AIMovieCompanionUseCase } from "@cinebridge/application";
import {
  AIChatRequestSchema,
  AICollectionSuggestRequestSchema,
  AIMovieAlchemyRequestSchema,
  AIOcrTicketRequestSchema,
  AIRecapQuerySchema,
  AIReviewSummaryRequestSchema,
  AIWatchlistTonightRequestSchema,
  UpdateAIConsentRequestSchema,
  UpdateRecommendationFeedbackRequestSchema,
} from "@cinebridge/contracts";
import type { createRequireAuthMiddleware } from "../middleware/auth.js";

const UuidParamSchema = z.string().uuid();
const ReindexBodySchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

export interface AIRouterDeps {
  requireAuth: ReturnType<typeof createRequireAuthMiddleware>;
  aiUseCase: AIMovieCompanionUseCase;
}

export function createAIRouter(deps: AIRouterDeps): Router {
  const router = Router();

  // Privacy & Consent Controls
  router.get("/v1/ai/consent", deps.requireAuth, async (req, res, next) => {
    try {
      const consent = await deps.aiUseCase.getConsent(req.principal!);
      res.status(200).json(consent);
    } catch (err) {
      next(err);
    }
  });

  router.patch("/v1/ai/consent", deps.requireAuth, async (req, res, next) => {
    try {
      const body = UpdateAIConsentRequestSchema.parse(req.body);
      const updated = await deps.aiUseCase.updateConsent(req.principal!, body, req.requestId);
      res.status(200).json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/ai/quota", deps.requireAuth, async (req, res, next) => {
    try {
      const quota = await deps.aiUseCase.getQuotaStatus(req.principal!);
      res.status(200).json(quota);
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/ai/taste-profile", deps.requireAuth, async (req, res, next) => {
    try {
      const profile = await deps.aiUseCase.getTasteProfile(req.principal!);
      res.status(200).json(profile);
    } catch (err) {
      next(err);
    }
  });

  // Closed-Loop Recommendation Feedback (👍 Liked, Accepted/Watchlisted, 👎 Dismissed, Already Seen)
  router.post("/v1/ai/recommendations/:id/feedback", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const body = UpdateRecommendationFeedbackRequestSchema.parse(req.body);
      const result = await deps.aiUseCase.recordRecommendationFeedback(req.principal!, id, body);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  // Grounded Conversational Discovery, Identification & Group Recommendations
  router.post("/v1/ai/chat", deps.requireAuth, async (req, res, next) => {
    try {
      const body = AIChatRequestSchema.parse(req.body);
      const reply = await deps.aiUseCase.chat(req.principal!, body);
      res.status(200).json(reply);
    } catch (err) {
      next(err);
    }
  });

  // Upgrade 1: Live Streaming SSE Chat (Real-Time Pipeline Progress + Token Stream + Final Grounded Payload)
  router.post("/v1/ai/chat/stream", deps.requireAuth, async (req, res) => {
    let body;
    try {
      body = AIChatRequestSchema.parse(req.body);
    } catch (err) {
      res.status(400).json({
        code: "VALIDATION_ERROR",
        detail: err instanceof Error ? err.message : "Invalid chat request",
      });
      return;
    }

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    let closed = false;
    req.on("close", () => {
      closed = true;
    });

    const writeEvent = (event: string, data: unknown) => {
      if (closed) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const reply = await deps.aiUseCase.chat(req.principal!, body, (progress) => {
        writeEvent("progress", progress);
      });

      writeEvent("progress", {
        step: "streaming_reply",
        label: "Writing curated picks…",
      });

      // Stream the editorial response in crisp word groups so the user sees immediate fluid output
      const words = reply.assistantMessage.split(/(\s+)/);
      const chunkSize = 4;
      for (let i = 0; i < words.length; i += chunkSize) {
        if (closed) break;
        const delta = words.slice(i, i + chunkSize).join("");
        if (delta) {
          writeEvent("token", { delta });
          await new Promise((r) => setTimeout(r, 16));
        }
      }

      writeEvent("result", reply);
      writeEvent("done", { ok: true });
    } catch (err) {
      writeEvent("error", {
        message: err instanceof Error ? err.message : "AI request failed",
      });
    } finally {
      if (!closed) res.end();
    }
  });

  // Upgrade 2: Multi-User Taste Blend Candidates (Friends + Film Clubs)
  router.get("/v1/ai/blend-candidates", deps.requireAuth, async (req, res, next) => {
    try {
      const candidates = await deps.aiUseCase.getBlendCandidates(req.principal!);
      res.status(200).json(candidates);
    } catch (err) {
      next(err);
    }
  });

  // Upgrade 3: "Pick From My Watchlist Tonight" Mode
  router.post("/v1/ai/watchlist-tonight", deps.requireAuth, async (req, res, next) => {
    try {
      const body = AIWatchlistTonightRequestSchema.parse(req.body ?? {});
      const reply = await deps.aiUseCase.recommendFromWatchlistTonight(req.principal!, body);
      res.status(200).json(reply);
    } catch (err) {
      next(err);
    }
  });

  // Upgrade 4: "Movie Alchemy" Vector Mixer (Movie A + Movie B - Vibe/Movie C)
  router.post("/v1/ai/alchemy", deps.requireAuth, async (req, res, next) => {
    try {
      const body = AIMovieAlchemyRequestSchema.parse(req.body);
      const result = await deps.aiUseCase.mixMovieAlchemy(req.principal!, body);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  // Upgrade 5B: Proactive "Top 3 New Drops Made For You" Weekly Briefing
  router.get("/v1/ai/weekly-drops", deps.requireAuth, async (req, res, next) => {
    try {
      const drops = await deps.aiUseCase.getWeeklyPersonalDrops(req.principal!);
      res.status(200).json(drops);
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/ai/conversations", deps.requireAuth, async (req, res, next) => {
    try {
      const items = await deps.aiUseCase.listConversations(req.principal!, 30);
      res.status(200).json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/ai/conversations/:id", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const conv = await deps.aiUseCase.getConversation(req.principal!, id);
      res.status(200).json(conv);
    } catch (err) {
      next(err);
    }
  });

  router.delete("/v1/ai/conversations/:id", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      await deps.aiUseCase.deleteConversation(req.principal!, id);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.delete("/v1/ai/data", deps.requireAuth, async (req, res, next) => {
    try {
      const result = await deps.aiUseCase.deleteAllUserAIData(req.principal!, req.requestId);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  // Collection Assistant (Requires User Confirmation)
  router.post("/v1/ai/collections/suggest", deps.requireAuth, async (req, res, next) => {
    try {
      const body = AICollectionSuggestRequestSchema.parse(req.body);
      const suggestion = await deps.aiUseCase.suggestCollection(req.principal!, body);
      res.status(200).json(suggestion);
    } catch (err) {
      next(err);
    }
  });

  // Cinema Diary Ticket OCR Assistant (Redacts PII before LLM, Requires Confirmation)
  router.post("/v1/ai/diary/ocr", deps.requireAuth, async (req, res, next) => {
    try {
      const body = AIOcrTicketRequestSchema.parse(req.body);
      const suggestion = await deps.aiUseCase.extractTicketDraft(req.principal!, body);
      res.status(200).json(suggestion);
    } catch (err) {
      next(err);
    }
  });

  // Spoiler-Safe Review Summary
  router.post("/v1/ai/reviews/summary", deps.requireAuth, async (req, res, next) => {
    try {
      const body = AIReviewSummaryRequestSchema.parse(req.body);
      const summary = await deps.aiUseCase.summarizeTitleReviews(req.principal!, body);
      res.status(200).json(summary);
    } catch (err) {
      next(err);
    }
  });

  // Verified Annual Recap & Trivia Quiz
  router.get("/v1/ai/recap", deps.requireAuth, async (req, res, next) => {
    try {
      const query = AIRecapQuerySchema.parse(req.query);
      const recap = await deps.aiUseCase.generateAnnualRecap(req.principal!, query);
      res.status(200).json(recap);
    } catch (err) {
      next(err);
    }
  });

  // Admin: Index canonical catalog embeddings into Upstash Vector
  router.post("/v1/admin/ai/reindex", deps.requireAuth, async (req, res, next) => {
    try {
      const { limit } = ReindexBodySchema.parse(req.body ?? {});
      const result = await deps.aiUseCase.indexCatalogEmbeddings(
        req.principal!,
        limit,
        req.requestId,
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
