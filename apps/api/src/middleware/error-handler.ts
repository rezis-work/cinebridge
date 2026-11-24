import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import type { Logger } from "@cinebridge/application";
import type { ApiErrorResponse } from "@cinebridge/contracts";
import { DomainError } from "@cinebridge/domain";

export function createErrorHandler(logger: Logger) {
  return (err: unknown, req: Request, res: Response, _next: NextFunction): void => {
    const requestId = req.requestId ?? "unknown";

    if (err instanceof ZodError) {
      const payload: ApiErrorResponse = {
        type: "https://cinebridge.dev/errors/validation",
        title: "Validation Failed",
        status: 400,
        code: "VALIDATION_ERROR",
        detail: "One or more request fields failed validation",
        requestId,
        details: { issues: err.issues },
      };
      res.status(400).json(payload);
      return;
    }

    if (err instanceof DomainError) {
      const payload: ApiErrorResponse = {
        type: `https://cinebridge.dev/errors/${err.code.toLowerCase()}`,
        title: err.name,
        status: err.statusCode,
        code: err.code,
        detail: err.message,
        requestId,
        ...(err.details ? { details: err.details } : {}),
      };
      res.status(err.statusCode).json(payload);
      return;
    }

    logger.error("Unhandled API error", {
      requestId,
      method: req.method,
      path: req.path,
      errorName: err instanceof Error ? err.name : typeof err,
      errorMessage: err instanceof Error ? err.message : String(err),
    });

    const payload: ApiErrorResponse = {
      type: "https://cinebridge.dev/errors/internal",
      title: "Internal Server Error",
      status: 500,
      code: "INTERNAL_ERROR",
      detail: "An unexpected error occurred",
      requestId,
    };
    res.status(500).json(payload);
  };
}
