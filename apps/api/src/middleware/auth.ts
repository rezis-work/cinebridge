import type { NextFunction, Request, Response } from "express";
import type { AuthenticateSessionUseCase } from "@cinebridge/application";
import { ForbiddenError, UnauthorizedError } from "@cinebridge/domain";

export interface AuthMiddlewareOptions {
  cookieName: string;
  allowedOrigins: string[];
  authenticateSession: AuthenticateSessionUseCase;
}

const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function createRequireAuthMiddleware(options: AuthMiddlewareOptions) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const authHeader = req.header("authorization");
      let rawToken: string | undefined;
      let usedCookie = false;

      if (authHeader && authHeader.startsWith("Bearer ")) {
        rawToken = authHeader.slice("Bearer ".length).trim();
      } else if (req.cookies && typeof req.cookies[options.cookieName] === "string") {
        rawToken = req.cookies[options.cookieName] as string;
        usedCookie = true;
      }

      if (!rawToken) {
        throw new UnauthorizedError("Authentication required");
      }

      // Basic CSRF defense for cookie-authenticated state-changing requests
      if (usedCookie && STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
        const origin = req.header("origin");
        if (origin && !options.allowedOrigins.includes(origin)) {
          throw new ForbiddenError("Invalid request origin", "CSRF_ORIGIN_MISMATCH");
        }
      }

      req.principal = await options.authenticateSession.execute(rawToken);
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Attaches req.principal if a valid session cookie or Bearer token is present;
 * proceeds anonymously otherwise (used for PUBLIC / UNLISTED shared resources).
 */
export function createOptionalAuthMiddleware(options: AuthMiddlewareOptions) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const authHeader = req.header("authorization");
      let rawToken: string | undefined;
      if (authHeader && authHeader.startsWith("Bearer ")) {
        rawToken = authHeader.slice("Bearer ".length).trim();
      } else if (req.cookies && typeof req.cookies[options.cookieName] === "string") {
        rawToken = req.cookies[options.cookieName] as string;
      }

      if (rawToken) {
        try {
          req.principal = await options.authenticateSession.execute(rawToken);
        } catch {
          // Invalid or expired token on optional-auth route falls back to anonymous viewer
          req.principal = undefined;
        }
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
