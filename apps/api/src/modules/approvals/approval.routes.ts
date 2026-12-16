import { CreateApprovalRequestSchema } from "@linkedin-mcp/shared";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { requireCsrf, requireSession } from "../../middleware/requireAuth.js";
import type { AuthService } from "../auth/auth.service.js";
import type { ApprovalService } from "./approval.service.js";

const DraftIdSchema = z.object({ draftId: z.string().uuid() });
const ApprovalIdSchema = z.object({ approvalId: z.string().uuid() });

export function createApprovalRouter(
  approvalService: ApprovalService,
  authService: AuthService,
): Router {
  const router = Router();
  const auth = requireSession(authService);

  router.post(
    "/drafts/:draftId/approvals",
    auth,
    requireCsrf,
    async (req: Request, res: Response) => {
      const { draftId } = DraftIdSchema.parse(req.params);
      const body = CreateApprovalRequestSchema.parse(req.body);
      const approval = await approvalService.createApproval({
        userId: req.authSession!.userId,
        draftId,
        draftVersionId: body.draftVersionId,
        ...(body.intendedScheduledForUtc !== undefined
          ? { intendedScheduledForUtc: body.intendedScheduledForUtc }
          : {}),
        ...(body.intendedTimezone !== undefined ? { intendedTimezone: body.intendedTimezone } : {}),
        ...(req.correlationId ? { correlationId: req.correlationId } : {}),
      });
      res.status(201).json({ approval });
    },
  );

  router.get("/approvals/:approvalId", auth, async (req: Request, res: Response) => {
    const { approvalId } = ApprovalIdSchema.parse(req.params);
    const approval = await approvalService.getApproval(req.authSession!.userId, approvalId);
    res.status(200).json({ approval });
  });

  router.post(
    "/approvals/:approvalId/revoke",
    auth,
    requireCsrf,
    async (req: Request, res: Response) => {
      const { approvalId } = ApprovalIdSchema.parse(req.params);
      const approval = await approvalService.revokeApproval(
        req.authSession!.userId,
        approvalId,
        req.correlationId,
      );
      res.status(200).json({ approval });
    },
  );

  return router;
}
