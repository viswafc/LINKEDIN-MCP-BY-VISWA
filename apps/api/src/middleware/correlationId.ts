import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      correlationId?: string;
    }
  }
}

export function correlationIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header("x-request-id")?.trim();
  const correlationId = incoming && incoming.length <= 128 ? incoming : randomUUID();
  req.correlationId = correlationId;
  res.setHeader("x-request-id", correlationId);
  next();
}
