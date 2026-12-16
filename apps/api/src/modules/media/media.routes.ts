import { RegisterMediaRequestSchema } from "@linkedin-mcp/shared";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { requireCsrf, requireSession } from "../../middleware/requireAuth.js";
import type { AuthService } from "../auth/auth.service.js";
import type { MediaService } from "./media.service.js";

const MediaParamsSchema = z.object({ mediaId: z.string().uuid() });

export function createMediaRouter(mediaService: MediaService, authService: AuthService): Router {
  const router = Router();
  const auth = requireSession(authService);

  router.post("/initialize", auth, requireCsrf, async (req: Request, res: Response) => {
    const body = RegisterMediaRequestSchema.parse(req.body);
    const result = await mediaService.initializeMediaUpload({
      userId: req.authSession!.userId,
      ...body,
      ...(req.correlationId ? { correlationId: req.correlationId } : {}),
    });
    res.status(201).json(result);
  });

  router.post("/:mediaId/complete", auth, requireCsrf, async (req: Request, res: Response) => {
    const { mediaId } = MediaParamsSchema.parse(req.params);
    const result = await mediaService.completeMediaUpload({
      userId: req.authSession!.userId,
      mediaId,
      ...(req.correlationId ? { correlationId: req.correlationId } : {}),
    });
    res.status(200).json(result);
  });

  router.get("/", auth, async (req: Request, res: Response) => {
    const media = await mediaService.listMedia(req.authSession!.userId);
    res.status(200).json({ media });
  });

  return router;
}
