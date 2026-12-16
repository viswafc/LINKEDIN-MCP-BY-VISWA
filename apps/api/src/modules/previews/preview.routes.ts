import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { requireCsrf, requireSession } from "../../middleware/requireAuth.js";
import type { AuthService } from "../auth/auth.service.js";
import type { PreviewService } from "./preview.service.js";

const DraftIdSchema = z.object({ draftId: z.string().uuid() });
const PreviewBodySchema = z.object({ versionId: z.string().uuid().optional() }).optional();

export function createPreviewRouter(
  previewService: PreviewService,
  authService: AuthService,
): Router {
  const router = Router();
  const auth = requireSession(authService);

  router.post("/:draftId/preview", auth, requireCsrf, async (req: Request, res: Response) => {
    const { draftId } = DraftIdSchema.parse(req.params);
    const body = PreviewBodySchema.parse(req.body);
    const preview = await previewService.generatePreview({
      userId: req.authSession!.userId,
      draftId,
      ...(body?.versionId ? { versionId: body.versionId } : {}),
      ...(req.correlationId ? { correlationId: req.correlationId } : {}),
    });
    res.status(200).json({ preview });
  });

  return router;
}
