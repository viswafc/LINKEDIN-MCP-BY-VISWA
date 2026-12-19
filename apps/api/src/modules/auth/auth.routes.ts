import {
  LoginRequestSchema,
  PasswordForgotRequestSchema,
  PasswordResetRequestSchema,
  RegisterRequestSchema,
} from "@linkedin-mcp/shared";
import { Router, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import type { AppConfig } from "../../config/env.js";
import {
  CSRF_HEADER_NAME,
  requireCsrf,
  requireSession,
  SESSION_COOKIE_NAME,
} from "../../middleware/requireAuth.js";
import type { AuthService, IssuedSession } from "./auth.service.js";

function setSessionCookie(res: Response, config: AppConfig, issued: IssuedSession): void {
  res.cookie(SESSION_COOKIE_NAME, issued.rawSessionToken, {
    httpOnly: true,
    secure: config.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: issued.absoluteExpiresAt,
  });
  res.setHeader(CSRF_HEADER_NAME, issued.rawCsrfToken);
}

function clearSessionCookie(res: Response, config: AppConfig): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: config.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
}

export function createAuthRouter(authService: AuthService, config: AppConfig): Router {
  const router = Router();
  const authLimiter = rateLimit({
    windowMs: 60_000,
    max: config.NODE_ENV === "test" ? 100 : 20,
    standardHeaders: true,
    legacyHeaders: false,
  });

  router.post("/register", authLimiter, async (req: Request, res: Response) => {
    const input = RegisterRequestSchema.parse(req.body);
    const ua = req.header("user-agent");
    const issued = await authService.register({
      ...input,
      ...(req.correlationId ? { correlationId: req.correlationId } : {}),
      ...(req.ip ? { ipAddress: req.ip } : {}),
      ...(ua ? { userAgent: ua } : {}),
    });

    setSessionCookie(res, config, issued);
    res.status(201).json({
      user: issued.user,
      csrfToken: issued.rawCsrfToken,
    });
  });

  router.post("/login", authLimiter, async (req: Request, res: Response) => {
    const input = LoginRequestSchema.parse(req.body);
    const priorSessionToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const ua = req.header("user-agent");
    const issued = await authService.login({
      ...input,
      ...(priorSessionToken ? { priorSessionToken } : {}),
      ...(req.correlationId ? { correlationId: req.correlationId } : {}),
      ...(req.ip ? { ipAddress: req.ip } : {}),
      ...(ua ? { userAgent: ua } : {}),
    });

    setSessionCookie(res, config, issued);
    res.status(200).json({
      user: issued.user,
      csrfToken: issued.rawCsrfToken,
    });
  });

  router.get("/me", requireSession(authService), async (req: Request, res: Response) => {
    if (req.query["refreshCsrf"] === "1") {
      const csrfToken = await authService.refreshSessionCsrf(req.authSession!.sessionId);
      res.setHeader(CSRF_HEADER_NAME, csrfToken);
      res.status(200).json({ user: req.authSession!.user, csrfToken });
      return;
    }
    res.status(200).json({ user: req.authSession!.user });
  });

  router.post(
    "/logout",
    requireSession(authService),
    requireCsrf,
    async (req: Request, res: Response) => {
      await authService.logout(
        req.authSession!.sessionId,
        req.authSession!.userId,
        req.correlationId,
      );
      clearSessionCookie(res, config);
      res.status(200).json({ status: "logged_out" });
    },
  );

  router.post(
    "/logout-all",
    requireSession(authService),
    requireCsrf,
    async (req: Request, res: Response) => {
      await authService.logoutAll(req.authSession!.userId, req.correlationId);
      clearSessionCookie(res, config);
      res.status(200).json({ status: "logged_out_all" });
    },
  );

  router.post("/verify-email", authLimiter, async (req: Request, res: Response) => {
    const { token } = z.object({ token: z.string().trim().min(16).max(256) }).parse(req.body);
    await authService.verifyEmail(token, req.correlationId);
    res.status(200).json({ status: "verified" });
  });

  router.post("/password/forgot", authLimiter, async (req: Request, res: Response) => {
    const { email } = PasswordForgotRequestSchema.parse(req.body);
    await authService.requestPasswordReset(email, req.correlationId);
    res.status(200).json({
      status: "accepted",
      message: "If an account exists for that email, recovery instructions have been sent.",
    });
  });

  router.post("/password/reset", authLimiter, async (req: Request, res: Response) => {
    const { token, newPassword } = PasswordResetRequestSchema.parse(req.body);
    await authService.resetPassword(token, newPassword, req.correlationId);
    clearSessionCookie(res, config);
    res.status(200).json({ status: "password_reset" });
  });

  router.get(
    "/google/start",
    authLimiter,
    (req: Request, res: Response, next) => {
      if (req.query["mode"] === "link") {
        requireSession(authService)(req, res, next);
        return;
      }
      next();
    },
    async (req: Request, res: Response) => {
      const mode = req.query["mode"] === "link" ? "LINK" : "SIGNIN";
      const { authorizationUrl } = await authService.initiateGoogleAuth({
        mode,
        ...(req.authSession?.userId ? { userId: req.authSession.userId } : {}),
        ...(req.correlationId ? { correlationId: req.correlationId } : {}),
      });

      if (req.query["format"] === "json") {
        res.status(200).json({ authorizationUrl });
        return;
      }
      res.redirect(302, authorizationUrl);
    },
  );

  router.get("/google/callback", authLimiter, async (req: Request, res: Response) => {
    const webBase = config.WEB_BASE_URL.replace(/\/$/, "");
    const providerError =
      typeof req.query["error"] === "string" ? req.query["error"].slice(0, 64) : null;
    if (providerError) {
      res.redirect(302, `${webBase}/account?googleError=${encodeURIComponent(providerError)}`);
      return;
    }

    const code = typeof req.query["code"] === "string" ? req.query["code"] : "";
    const state = typeof req.query["state"] === "string" ? req.query["state"] : "";
    if (!code || !state) {
      res.redirect(302, `${webBase}/account?googleError=missing_parameters`);
      return;
    }

    const priorSessionToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const ua = req.header("user-agent");
    try {
      const result = await authService.handleGoogleCallback({
        code,
        state,
        ...(priorSessionToken ? { priorSessionToken } : {}),
        ...(req.correlationId ? { correlationId: req.correlationId } : {}),
        ...(req.ip ? { ipAddress: req.ip } : {}),
        ...(ua ? { userAgent: ua } : {}),
      });
      setSessionCookie(res, config, result.session);
      const statusFlag = result.mode === "LINK" ? "linked" : "connected";
      res.redirect(302, `${webBase}/account?google=${statusFlag}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Google Sign-In failed";
      res.redirect(302, `${webBase}/account?googleError=${encodeURIComponent(msg)}`);
    }
  });

  router.delete(
    "/google/link",
    requireSession(authService),
    requireCsrf,
    async (req: Request, res: Response) => {
      const user = await authService.unlinkGoogleAccount(
        req.authSession!.userId,
        req.correlationId,
      );
      res.status(200).json({ user });
    },
  );

  router.delete(
    "/account",
    requireSession(authService),
    requireCsrf,
    async (req: Request, res: Response) => {
      const { password } = z.object({ password: z.string().min(1).max(256) }).parse(req.body);
      await authService.deleteAccount(req.authSession!.userId, password, req.correlationId);
      clearSessionCookie(res, config);
      res.status(200).json({ status: "deleted" });
    },
  );

  return router;
}
