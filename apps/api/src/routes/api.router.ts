import { Router, type Response } from "express";
import type {
  AuthSessionResult,
  DiscoveryEnrichmentUseCase,
  GetAdminStatusUseCase,
  GetCurrentUserUseCase,
  HealthChecker,
  LoginUseCase,
  LogoutUseCase,
  RotateSessionUseCase,
  SignUpUseCase,
} from "@cinebridge/application";
import type { ApiEnv } from "@cinebridge/config";
import {
  buildOpenApiDocument,
  LoginRequestSchema,
  SignUpRequestSchema,
  UpdatePreferencesRequestSchema,
  UpdateProfileRequestSchema,
  type AuthSessionResponse,
  type CurrentUserResponse,
} from "@cinebridge/contracts";
import type { UserAccount } from "@cinebridge/domain";
import type { createRequireAuthMiddleware } from "../middleware/auth.js";

function mapAccountResponse(account: UserAccount): CurrentUserResponse {
  return {
    user: {
      id: account.user.id,
      email: account.user.email,
      role: account.user.role,
      emailVerifiedAt: account.user.emailVerifiedAt
        ? account.user.emailVerifiedAt.toISOString()
        : null,
      mfaEnabled: account.user.mfaEnabled,
      createdAt: account.user.createdAt.toISOString(),
    },
    profile: {
      id: account.profile.id,
      username: account.profile.username,
      displayName: account.profile.displayName,
      bio: account.profile.bio,
      avatarAssetKey: account.profile.avatarAssetKey,
      bannerAssetKey: account.profile.bannerAssetKey ?? null,
      accentTheme: account.profile.accentTheme ?? "amber",
      pinnedFavoriteTitleIds: account.profile.pinnedFavoriteTitleIds ?? [],
      showPassportPublicly: account.profile.showPassportPublicly ?? true,
      isPrivate: account.profile.isPrivate,
    },
    preference: {
      locale: account.preference.locale,
      countryCode: account.preference.countryCode,
      currencyCode: account.preference.currencyCode,
      timezone: account.preference.timezone,
      allowAiDiaryUsage: account.preference.allowAiDiaryUsage,
      defaultDiaryVisibility: account.preference.defaultDiaryVisibility,
      selectedStreamingServices: account.preference.selectedStreamingServices,
    },
  };
}

function mapSessionResponse(result: AuthSessionResult): AuthSessionResponse {
  return {
    ...mapAccountResponse(result.account),
    session: {
      id: result.session.id,
      accessToken: result.accessToken,
      expiresAt: result.session.expiresAt.toISOString(),
    },
  };
}

function setSessionCookie(res: Response, env: ApiEnv, token: string): void {
  res.cookie(env.SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SECURE ? "none" : "lax",
    maxAge: env.SESSION_TTL_SECONDS * 1000,
    path: "/",
  });
}

function clearSessionCookie(res: Response, env: ApiEnv): void {
  res.clearCookie(env.SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SECURE ? "none" : "lax",
    path: "/",
  });
}

export interface RoutesDependencies {
  env: ApiEnv;
  healthChecker: HealthChecker;
  requireAuth: ReturnType<typeof createRequireAuthMiddleware>;
  signUpUseCase: SignUpUseCase;
  loginUseCase: LoginUseCase;
  logoutUseCase: LogoutUseCase;
  rotateSessionUseCase: RotateSessionUseCase;
  getCurrentUserUseCase: GetCurrentUserUseCase;
  getAdminStatusUseCase: GetAdminStatusUseCase;
  discoveryEnrichmentUseCase: DiscoveryEnrichmentUseCase;
}

export function createApiRouter(deps: RoutesDependencies): Router {
  const router = Router();
  const openApiDoc = buildOpenApiDocument("0.1.0");

  router.get("/health", async (_req, res, next) => {
    try {
      const dbStatus = await deps.healthChecker.checkDatabase();
      const overall = dbStatus === "error" ? "degraded" : "ok";
      res.status(overall === "ok" ? 200 : 503).json({
        status: overall,
        service: "cinebridge-api",
        version: "0.1.0",
        timestamp: new Date().toISOString(),
        checks: { database: dbStatus },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/openapi.json", (_req, res) => {
    res.status(200).json(openApiDoc);
  });

  router.post("/v1/auth/signup", async (req, res, next) => {
    try {
      const body = SignUpRequestSchema.parse(req.body);
      const result = await deps.signUpUseCase.execute({
        ...body,
        ipAddress: req.ip ?? null,
        userAgent: req.header("user-agent") ?? null,
        requestId: req.requestId,
      });
      setSessionCookie(res, deps.env, result.accessToken);
      res.status(201).json(mapSessionResponse(result));
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/auth/login", async (req, res, next) => {
    try {
      const body = LoginRequestSchema.parse(req.body);
      const result = await deps.loginUseCase.execute({
        ...body,
        ipAddress: req.ip ?? null,
        userAgent: req.header("user-agent") ?? null,
        requestId: req.requestId,
      });
      setSessionCookie(res, deps.env, result.accessToken);
      res.status(200).json(mapSessionResponse(result));
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/auth/refresh", deps.requireAuth, async (req, res, next) => {
    try {
      const result = await deps.rotateSessionUseCase.execute({
        principal: req.principal!,
        ipAddress: req.ip ?? null,
        userAgent: req.header("user-agent") ?? null,
        requestId: req.requestId,
      });
      setSessionCookie(res, deps.env, result.accessToken);
      res.status(200).json(mapSessionResponse(result));
    } catch (err) {
      next(err);
    }
  });

  router.post("/v1/auth/logout", deps.requireAuth, async (req, res, next) => {
    try {
      await deps.logoutUseCase.execute({
        principal: req.principal!,
        requestId: req.requestId,
      });
      clearSessionCookie(res, deps.env);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/me", deps.requireAuth, async (req, res, next) => {
    try {
      const account = await deps.getCurrentUserUseCase.execute(req.principal!);
      res.status(200).json(mapAccountResponse(account));
    } catch (err) {
      next(err);
    }
  });

  router.patch("/v1/me/preferences", deps.requireAuth, async (req, res, next) => {
    try {
      const body = UpdatePreferencesRequestSchema.parse(req.body);
      const updated = await deps.discoveryEnrichmentUseCase.updatePreferences(req.principal!, body);
      res.status(200).json(mapAccountResponse(updated));
    } catch (err) {
      next(err);
    }
  });

  router.patch("/v1/me/profile", deps.requireAuth, async (req, res, next) => {
    try {
      const body = UpdateProfileRequestSchema.parse(req.body);
      const updated = await deps.discoveryEnrichmentUseCase.updateProfile(req.principal!, body);
      res.status(200).json(mapAccountResponse(updated));
    } catch (err) {
      next(err);
    }
  });

  router.get("/v1/admin/status", deps.requireAuth, (req, res, next) => {
    try {
      const status = deps.getAdminStatusUseCase.execute(req.principal!);
      res.status(200).json(status);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
