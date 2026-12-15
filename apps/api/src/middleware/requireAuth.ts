import type { NextFunction, Request, Response } from "express";
import { AppError } from "../core/errors.js";
import type { AuthService, SessionContext } from "../modules/auth/auth.service.js";
import { hashOpaqueToken, timingSafeEqualStrings } from "../security/cryptoTokens.js";

export const SESSION_COOKIE_NAME = "linkedin_mcp_session";
export const CSRF_HEADER_NAME = "x-csrf-token";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      authSession?: SessionContext;
    }
  }
}

export function requireSession(authService: AuthService) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const rawCookie = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    if (!rawCookie) {
      next(
        new AppError({
          statusCode: 401,
          code: "UNAUTHORIZED",
          message: "Authentication required",
        }),
      );
      return;
    }

    try {
      const session = await authService.authenticateSession(rawCookie);
      if (!session) {
        next(
          new AppError({
            statusCode: 401,
            code: "UNAUTHORIZED",
            message: "Session is invalid or expired",
          }),
        );
        return;
      }

      req.authSession = session;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireCsrf(req: Request, _res: Response, next: NextFunction): void {
  const session = req.authSession;
  if (!session) {
    next(
      new AppError({
        statusCode: 401,
        code: "UNAUTHORIZED",
        message: "Authentication required",
      }),
    );
    return;
  }

  const providedToken = req.header(CSRF_HEADER_NAME)?.trim();
  if (!providedToken) {
    next(
      new AppError({
        statusCode: 403,
        code: "FORBIDDEN",
        message: "Missing CSRF token",
      }),
    );
    return;
  }

  const providedHash = hashOpaqueToken(providedToken);
  if (!timingSafeEqualStrings(providedHash, session.csrfTokenHash)) {
    next(
      new AppError({
        statusCode: 403,
        code: "FORBIDDEN",
        message: "Invalid CSRF token",
      }),
    );
    return;
  }

  next();
}
