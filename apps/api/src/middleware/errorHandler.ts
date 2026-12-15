import type { NextFunction, Request, Response } from "express";
import type { Logger } from "pino";
import { ZodError } from "zod";
import type { ApiErrorResponse } from "@linkedin-mcp/shared";
import { AppError } from "../core/errors.js";

export function notFoundHandler(req: Request, res: Response): void {
  const payload: ApiErrorResponse = {
    error: {
      code: "NOT_FOUND",
      message: `Route ${req.method} ${req.path} not found`,
      ...(req.correlationId ? { correlationId: req.correlationId } : {}),
    },
  };
  res.status(404).json(payload);
}

export function errorHandler(logger: Logger) {
  return (err: unknown, req: Request, res: Response, _next: NextFunction): void => {
    if (err instanceof AppError) {
      const payload: ApiErrorResponse = {
        error: {
          code: err.code,
          message: err.message,
          ...(req.correlationId ? { correlationId: req.correlationId } : {}),
          ...(err.details ? { details: err.details } : {}),
        },
      };
      res.status(err.statusCode).json(payload);
      return;
    }

    if (err instanceof ZodError) {
      const payload: ApiErrorResponse = {
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed",
          ...(req.correlationId ? { correlationId: req.correlationId } : {}),
          details: {
            issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
          },
        },
      };
      res.status(400).json(payload);
      return;
    }

    if (
      typeof err === "object" &&
      err !== null &&
      "type" in err &&
      (err as { type?: string }).type === "entity.too.large"
    ) {
      const payload: ApiErrorResponse = {
        error: {
          code: "PAYLOAD_TOO_LARGE",
          message: "Request payload exceeds configured size limit",
          ...(req.correlationId ? { correlationId: req.correlationId } : {}),
        },
      };
      res.status(413).json(payload);
      return;
    }

    logger.error(
      {
        correlationId: req.correlationId,
        err: err instanceof Error ? { name: err.name, message: err.message } : "Unknown error",
      },
      "unhandled_error",
    );

    const payload: ApiErrorResponse = {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected internal error occurred",
        ...(req.correlationId ? { correlationId: req.correlationId } : {}),
      },
    };
    res.status(500).json(payload);
  };
}
