import { PublishingAuthorizationModeSchema } from "@linkedin-mcp/shared";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { requireCsrf, requireSession } from "../../middleware/requireAuth.js";
import type { AuthService } from "../auth/auth.service.js";
import type { LinkedInService } from "./linkedin.service.js";

const AccountIdParamsSchema = z.object({
  accountId: z.string().uuid(),
});

const CallbackQuerySchema = z.object({
  state: z.string().optional(),
  code: z.string().optional(),
  error: z.string().optional(),
  error_description: z.string().optional(),
});

export function createLinkedInRouter(
  linkedInService: LinkedInService,
  authService: AuthService,
  webBaseUrl = "http://127.0.0.1:5173",
): Router {
  const router = Router();
  const auth = requireSession(authService);

  router.post("/connect", auth, requireCsrf, async (req: Request, res: Response) => {
    const result = await linkedInService.initiateConnection({
      userId: req.authSession!.userId,
      sessionId: req.authSession!.sessionId,
      ...(req.correlationId ? { correlationId: req.correlationId } : {}),
    });
    res.status(200).json(result);
  });

  router.get("/oauth/callback", auth, async (req: Request, res: Response) => {
    const query = CallbackQuerySchema.parse(req.query);
    const account = await linkedInService.handleCallback({
      userId: req.authSession!.userId,
      sessionId: req.authSession!.sessionId,
      ...(query.state !== undefined ? { state: query.state } : {}),
      ...(query.code !== undefined ? { code: query.code } : {}),
      ...(query.error !== undefined ? { error: query.error } : {}),
      ...(query.error_description !== undefined
        ? { errorDescription: query.error_description }
        : {}),
      ...(req.correlationId ? { correlationId: req.correlationId } : {}),
    });
    if (req.accepts(["json", "html"]) === "html") {
      const target = new URL(webBaseUrl);
      target.searchParams.set("linkedin", "connected");
      res.redirect(302, target.toString());
      return;
    }
    res.status(200).json({ account });
  });

  router.get("/accounts", auth, async (req: Request, res: Response) => {
    const accounts = await linkedInService.listAccounts(req.authSession!.userId);
    res.status(200).json({ accounts });
  });

  router.get("/accounts/:accountId", auth, async (req: Request, res: Response) => {
    const { accountId } = AccountIdParamsSchema.parse(req.params);
    const account = await linkedInService.getAccount(req.authSession!.userId, accountId);
    res.status(200).json({ account });
  });

  router.get("/accounts/:accountId/permissions", auth, async (req: Request, res: Response) => {
    const { accountId } = AccountIdParamsSchema.parse(req.params);
    const permissions = await linkedInService.getAccountPermissions(
      req.authSession!.userId,
      accountId,
    );
    res.status(200).json({ permissions });
  });

  router.post(
    "/accounts/:accountId/reauthorize",
    auth,
    requireCsrf,
    async (req: Request, res: Response) => {
      const { accountId } = AccountIdParamsSchema.parse(req.params);
      await linkedInService.getAccount(req.authSession!.userId, accountId);
      const result = await linkedInService.initiateConnection({
        userId: req.authSession!.userId,
        sessionId: req.authSession!.sessionId,
        ...(req.correlationId ? { correlationId: req.correlationId } : {}),
      });
      res.status(200).json(result);
    },
  );

  router.patch(
    "/accounts/:accountId/publishing-policy",
    auth,
    requireCsrf,
    async (req: Request, res: Response) => {
      const { accountId } = AccountIdParamsSchema.parse(req.params);
      const { publishingMode } = z
        .object({ publishingMode: PublishingAuthorizationModeSchema })
        .parse(req.body);
      const account = await linkedInService.updatePublishingPolicy({
        userId: req.authSession!.userId,
        accountId,
        publishingMode,
        actorType: "USER",
        ...(req.correlationId ? { correlationId: req.correlationId } : {}),
      });
      res.status(200).json({ account });
    },
  );

  router.delete("/accounts/:accountId", auth, requireCsrf, async (req: Request, res: Response) => {
    const { accountId } = AccountIdParamsSchema.parse(req.params);
    const result = await linkedInService.disconnectAccount(
      req.authSession!.userId,
      accountId,
      req.correlationId,
    );
    res.status(200).json(result);
  });

  return router;
}
