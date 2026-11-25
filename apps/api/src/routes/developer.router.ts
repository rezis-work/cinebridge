import { Router } from "express";
import { z } from "zod";
import type { DeveloperPlatformUseCase } from "@cinebridge/application";
import {
  buildDeveloperOpenApiDocument,
  CreateApiKeyRequestSchema,
  CreateDeveloperAccountRequestSchema,
  CreateDeveloperWebhookRequestSchema,
  DeveloperCatalogQuerySchema,
} from "@cinebridge/contracts";
import type { createRequireAuthMiddleware } from "../middleware/auth.js";

const UuidParamSchema = z.string().uuid();
const LimitQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export interface DeveloperRouterDeps {
  requireAuth: ReturnType<typeof createRequireAuthMiddleware>;
  developerUseCase: DeveloperPlatformUseCase;
}

export function createDeveloperRouter(deps: DeveloperRouterDeps): Router {
  const router = Router();

  // Dedicated Developer OpenAPI 3.1.0 Spec (drives TypeScript & Python SDKs)
  router.get("/v1/developer/openapi.json", (_req, res) => {
    res.status(200).json(buildDeveloperOpenApiDocument());
  });

  // ========================================================
  // Developer Portal Account, Key & Webhook Management (Session Auth)
  // ========================================================

  router.get("/v1/developer/account", deps.requireAuth, async (req, res, next) => {
    try {
      const account = await deps.developerUseCase.getMyAccount(req.principal!);
      res.status(200).json({ account });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/developer/account", deps.requireAuth, async (req, res, next) => {
    try {
      const body = CreateDeveloperAccountRequestSchema.parse(req.body);
      const account = await deps.developerUseCase.createAccount(
        req.principal!,
        body,
        req.requestId,
      );
      res.status(201).json(account);
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/developer/keys", deps.requireAuth, async (req, res, next) => {
    try {
      const items = await deps.developerUseCase.listApiKeys(req.principal!);
      res.status(200).json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/developer/keys", deps.requireAuth, async (req, res, next) => {
    try {
      const body = CreateApiKeyRequestSchema.parse(req.body);
      const created = await deps.developerUseCase.createApiKey(
        req.principal!,
        body,
        req.requestId,
      );
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.delete("/v1/developer/keys/:id", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      await deps.developerUseCase.revokeApiKey(req.principal!, id, req.requestId);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/developer/usage", deps.requireAuth, async (req, res, next) => {
    try {
      const summary = await deps.developerUseCase.getUsageSummary(req.principal!);
      res.status(200).json(summary);
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/developer/webhooks", deps.requireAuth, async (req, res, next) => {
    try {
      const items = await deps.developerUseCase.listWebhookEndpoints(req.principal!);
      res.status(200).json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/developer/webhooks", deps.requireAuth, async (req, res, next) => {
    try {
      const body = CreateDeveloperWebhookRequestSchema.parse(req.body);
      const created = await deps.developerUseCase.createWebhookEndpoint(
        req.principal!,
        body,
        req.requestId,
      );
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/developer/webhooks/:id/test", deps.requireAuth, async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const delivery = await deps.developerUseCase.dispatchTestWebhook(req.principal!, id);
      res.status(200).json(delivery);
    } catch (err) {
      next(err);
    }
  });

  // ========================================================
  // Metered Redistributable Data API (X-API-Key Auth + Rights Filter)
  // ========================================================

  router.get("/v1/developer/catalog/titles", async (req, res, next) => {
    try {
      const query = DeveloperCatalogQuerySchema.parse(req.query);
      const result = await deps.developerUseCase.listRedistributableTitles(
        req.header("x-api-key"),
        query,
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/developer/catalog/titles/:id", async (req, res, next) => {
    try {
      const id = UuidParamSchema.parse(req.params.id);
      const title = await deps.developerUseCase.getRedistributableTitle(
        req.header("x-api-key"),
        id,
      );
      res.status(200).json(title);
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/developer/releases/upcoming", async (req, res, next) => {
    try {
      const { limit } = LimitQuerySchema.parse(req.query);
      const result = await deps.developerUseCase.listUpcomingReleases(
        req.header("x-api-key"),
        limit,
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
