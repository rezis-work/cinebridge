import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import type { Container } from "inversify";
import { pinoHttp } from "pino-http";
import type { Logger as PinoInstance } from "pino";
import { DB_TYPES, type PrismaClient } from "@cinebridge/db";
import {
  TYPES,
  type AdminCatalogOpsUseCase,
  type AIMovieCompanionUseCase,
  type AuthenticateSessionUseCase,
  type BillingUseCase,
  type CinemaDiaryUseCase,
  type CinemaPartnerUseCase,
  type CollectionUseCase,
  type CommercialReadinessUseCase,
  type CommunityExpansionUseCase,
  type DeveloperPlatformUseCase,
  type DiscoveryEnrichmentUseCase,
  type GetAdminStatusUseCase,
  type GetCurrentUserUseCase,
  type GetSeriesSeasonsUseCase,
  type GetTitleDetailUseCase,
  type GetTrendingTitlesUseCase,
  type GetUpcomingEpisodesUseCase,
  type HealthChecker,
  type Logger,
  type LoginUseCase,
  type LogoutUseCase,
  type ModerationUseCase,
  type PersonalLibraryUseCase,
  type RotateSessionUseCase,
  type SearchCatalogUseCase,
  type SignUpUseCase,
  type SocialUseCase,
  type VectorStoreProvider,
} from "@cinebridge/application";
import type { ApiEnv } from "@cinebridge/config";
import {
  createOptionalAuthMiddleware,
  createRequireAuthMiddleware,
} from "./middleware/auth.js";
import { createErrorHandler } from "./middleware/error-handler.js";
import { requestIdMiddleware } from "./middleware/request-id.js";
import { createApiRouter } from "./routes/api.router.js";
import { createCatalogRouter } from "./routes/catalog.router.js";
import { createDiaryRouter } from "./routes/diary.router.js";
import { createLibraryRouter } from "./routes/library.router.js";
import { createSocialRouter } from "./routes/social.router.js";
import { createAIRouter } from "./routes/ai.router.js";
import { createBillingPartnersRouter } from "./routes/billing.router.js";
import { createDeveloperRouter } from "./routes/developer.router.js";
import { createCommunityRouter } from "./routes/community.router.js";
import { createSearchRouter } from "./routes/search.router.js";
import { createMatchmakerRouter } from "./routes/matchmaker.router.js";
import { createWrappedRouter } from "./routes/wrapped.router.js";
import { createPredictionsRouter } from "./routes/predictions.router.js";
import { createAlertsRouter } from "./routes/alerts.router.js";
import { createDailyRouter } from "./routes/daily.router.js";
import { createBracketsRouter } from "./routes/brackets.router.js";
import { createAtlasRouter } from "./routes/atlas.router.js";
import { createConnectionsRouter } from "./routes/connections.router.js";
import { createBingoRouter } from "./routes/bingo.router.js";
import { createAIStudioRouter } from "./routes/ai-studio.router.js";

export function createExpressApp(
  container: Container,
  env: ApiEnv,
  pinoInstance: PinoInstance,
): Express {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(requestIdMiddleware);
  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGINS,
      credentials: true,
    }),
  );

  if (env.NODE_ENV !== "test") {
    app.use(
      pinoHttp({
        logger: pinoInstance,
        customProps: (req) => ({ requestId: req.requestId }),
      }),
    );
  }

  // Higher JSON payload limit strictly for base64 image uploads & bulk imports; all other routes capped at 256kb
  app.use("/v1/cinema-visits/:id/media", express.json({ limit: "16mb" }));
  app.use("/v1/ai/diary/ocr", express.json({ limit: "10mb" }));
  app.use("/v1/me/watch-history/smart-import", express.json({ limit: "2mb" }));
  app.use(
    express.json({
      limit: "256kb",
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: string }).rawBody = buf.toString("utf8");
      },
    }),
  );
  app.use(cookieParser());

  // Basic rate limiter (Phase 2+ swaps to Redis store for multi-instance deployment)
  if (env.NODE_ENV !== "test") {
    app.use(
      "/v1/auth",
      rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 60,
        standardHeaders: "draft-7",
        legacyHeaders: false,
      }),
    );
  }

  const authMiddlewareOpts = {
    cookieName: env.SESSION_COOKIE_NAME,
    allowedOrigins: env.CORS_ORIGINS,
    authenticateSession: container.get<AuthenticateSessionUseCase>(
      TYPES.AuthenticateSessionUseCase,
    ),
  };
  const requireAuth = createRequireAuthMiddleware(authMiddlewareOpts);
  const optionalAuth = createOptionalAuthMiddleware(authMiddlewareOpts);

  app.use(
    createApiRouter({
      env,
      healthChecker: container.get<HealthChecker>(TYPES.HealthChecker),
      requireAuth,
      signUpUseCase: container.get<SignUpUseCase>(TYPES.SignUpUseCase),
      loginUseCase: container.get<LoginUseCase>(TYPES.LoginUseCase),
      logoutUseCase: container.get<LogoutUseCase>(TYPES.LogoutUseCase),
      rotateSessionUseCase: container.get<RotateSessionUseCase>(TYPES.RotateSessionUseCase),
      getCurrentUserUseCase: container.get<GetCurrentUserUseCase>(TYPES.GetCurrentUserUseCase),
      getAdminStatusUseCase: container.get<GetAdminStatusUseCase>(TYPES.GetAdminStatusUseCase),
      discoveryEnrichmentUseCase: container.get<DiscoveryEnrichmentUseCase>(
        TYPES.DiscoveryEnrichmentUseCase,
      ),
    }),
  );

  app.use(
    createCatalogRouter({
      requireAuth,
      optionalAuth,
      searchCatalogUseCase: container.get<SearchCatalogUseCase>(TYPES.SearchCatalogUseCase),
      getTrendingTitlesUseCase: container.get<GetTrendingTitlesUseCase>(
        TYPES.GetTrendingTitlesUseCase,
      ),
      getTitleDetailUseCase: container.get<GetTitleDetailUseCase>(TYPES.GetTitleDetailUseCase),
      getSeriesSeasonsUseCase: container.get<GetSeriesSeasonsUseCase>(
        TYPES.GetSeriesSeasonsUseCase,
      ),
      getUpcomingEpisodesUseCase: container.get<GetUpcomingEpisodesUseCase>(
        TYPES.GetUpcomingEpisodesUseCase,
      ),
      adminCatalogOpsUseCase: container.get<AdminCatalogOpsUseCase>(TYPES.AdminCatalogOpsUseCase),
      discoveryEnrichmentUseCase: container.get<DiscoveryEnrichmentUseCase>(
        TYPES.DiscoveryEnrichmentUseCase,
      ),
      prisma: container.isBound(DB_TYPES.PrismaClient)
        ? container.get<PrismaClient>(DB_TYPES.PrismaClient)
        : undefined,
      env,
      logger: pinoInstance,
    }),
  );

  const prismaClient = container.isBound(DB_TYPES.PrismaClient)
    ? container.get<PrismaClient>(DB_TYPES.PrismaClient)
    : undefined;

  app.use(
    createLibraryRouter({
      requireAuth,
      optionalAuth,
      personalLibraryUseCase: container.get<PersonalLibraryUseCase>(TYPES.PersonalLibraryUseCase),
      collectionUseCase: container.get<CollectionUseCase>(TYPES.CollectionUseCase),
      prisma: prismaClient,
      searchCatalogUseCase: container.get<SearchCatalogUseCase>(TYPES.SearchCatalogUseCase),
    }),
  );

  app.use(
    createDiaryRouter({
      requireAuth,
      optionalAuth,
      cinemaDiaryUseCase: container.get<CinemaDiaryUseCase>(TYPES.CinemaDiaryUseCase),
    }),
  );

  app.use(
    createSocialRouter({
      requireAuth,
      optionalAuth,
      socialUseCase: container.get<SocialUseCase>(TYPES.SocialUseCase),
      moderationUseCase: container.get<ModerationUseCase>(TYPES.ModerationUseCase),
      prisma: prismaClient,
    }),
  );

  app.use(
    createAIRouter({
      requireAuth,
      aiUseCase: container.get<AIMovieCompanionUseCase>(TYPES.AIMovieCompanionUseCase),
    }),
  );

  app.use(
    createBillingPartnersRouter({
      requireAuth,
      billingUseCase: container.get<BillingUseCase>(TYPES.BillingUseCase),
      cinemaPartnerUseCase: container.get<CinemaPartnerUseCase>(TYPES.CinemaPartnerUseCase),
      commercialReadinessUseCase: container.get<CommercialReadinessUseCase>(
        TYPES.CommercialReadinessUseCase,
      ),
    }),
  );

  app.use(
    createDeveloperRouter({
      requireAuth,
      developerUseCase: container.get<DeveloperPlatformUseCase>(TYPES.DeveloperPlatformUseCase),
    }),
  );

  app.use(
    createCommunityRouter({
      requireAuth,
      optionalAuth,
      communityUseCase: container.get<CommunityExpansionUseCase>(TYPES.CommunityExpansionUseCase),
    }),
  );

  app.use(
    createSearchRouter({
      optionalAuth,
      searchCatalogUseCase: container.get<SearchCatalogUseCase>(TYPES.SearchCatalogUseCase),
      getTrendingTitlesUseCase: container.get<GetTrendingTitlesUseCase>(
        TYPES.GetTrendingTitlesUseCase,
      ),
      prisma: container.isBound(DB_TYPES.PrismaClient)
        ? container.get<PrismaClient>(DB_TYPES.PrismaClient)
        : undefined,
      vectorStore: container.isBound(TYPES.VectorStoreProvider)
        ? container.get<VectorStoreProvider>(TYPES.VectorStoreProvider)
        : undefined,
    }),
  );

  app.use(
    createMatchmakerRouter({
      optionalAuth,
      prisma: prismaClient,
      vectorStore: container.isBound(TYPES.VectorStoreProvider)
        ? container.get<VectorStoreProvider>(TYPES.VectorStoreProvider)
        : undefined,
    }),
  );

  app.use(
    createWrappedRouter({
      requireAuth,
      prisma: prismaClient,
    }),
  );

  app.use(
    createPredictionsRouter({
      requireAuth,
      optionalAuth,
      prisma: prismaClient,
    }),
  );

  app.use(
    createAlertsRouter({
      requireAuth,
      prisma: prismaClient,
    }),
  );

  app.use(
    createDailyRouter({
      optionalAuth,
      prisma: prismaClient,
    }),
  );

  app.use(
    createBracketsRouter({
      requireAuth,
      optionalAuth,
      prisma: prismaClient,
    }),
  );

  app.use(
    createAtlasRouter({
      optionalAuth,
      prisma: prismaClient,
    }),
  );

  app.use(
    createConnectionsRouter({
      optionalAuth,
      prisma: prismaClient,
    }),
  );

  app.use(
    createBingoRouter({
      requireAuth,
      optionalAuth,
      prisma: prismaClient,
    }),
  );

  app.use(
    createAIStudioRouter({
      optionalAuth,
      prisma: prismaClient,
      searchCatalogUseCase: container.get<SearchCatalogUseCase>(TYPES.SearchCatalogUseCase),
      env,
    }),
  );

  // 404 handler
  app.use((req, res) => {
    res.status(404).json({
      type: "https://cinebridge.dev/errors/not_found",
      title: "Not Found",
      status: 404,
      code: "ROUTE_NOT_FOUND",
      detail: `Route ${req.method} ${req.path} was not found`,
      requestId: req.requestId,
    });
  });

  app.use(createErrorHandler(container.get<Logger>(TYPES.Logger)));
  return app;
}
