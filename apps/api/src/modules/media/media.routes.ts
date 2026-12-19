import {
  LINKEDIN_MAX_ALT_TEXT_LENGTH,
  LINKEDIN_MAX_IMAGES_PER_POST,
  RegisterMediaRequestSchema,
} from "@linkedin-mcp/shared";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { requireCsrf, requireSession } from "../../middleware/requireAuth.js";
import type { AuthService } from "../auth/auth.service.js";
import type { MediaService } from "./media.service.js";

const MediaParamsSchema = z.object({ mediaId: z.string().uuid() });
const BatchIngestSchema = z.object({
  linkedAccountId: z.string().uuid(),
  items: z
    .array(
      z.object({
        fileName: z.string().trim().min(1).max(255),
        mimeType: z.string().trim().min(3).max(128),
        base64Data: z.string().min(1).optional(),
        sourceUrl: z.string().url().optional(),
        altText: z.string().trim().max(LINKEDIN_MAX_ALT_TEXT_LENGTH).nullable().optional(),
        convertPdfToImages: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(LINKEDIN_MAX_IMAGES_PER_POST),
});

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

  router.post("/batch", auth, requireCsrf, async (req: Request, res: Response) => {
    const body = BatchIngestSchema.parse(req.body);
    const result = await mediaService.ingestFromChatBatch({
      userId: req.authSession!.userId,
      linkedAccountId: body.linkedAccountId,
      items: body.items.map((item) => ({
        fileName: item.fileName,
        mimeType: item.mimeType,
        ...(item.base64Data !== undefined ? { base64Data: item.base64Data } : {}),
        ...(item.sourceUrl !== undefined ? { sourceUrl: item.sourceUrl } : {}),
        ...(item.altText !== undefined ? { altText: item.altText } : {}),
        ...(item.convertPdfToImages !== undefined
          ? { convertPdfToImages: item.convertPdfToImages }
          : {}),
      })),
      ...(req.correlationId ? { correlationId: req.correlationId } : {}),
    });
    res.status(201).json(result);
  });

  router.delete("/:mediaId", auth, requireCsrf, async (req: Request, res: Response) => {
    const { mediaId } = MediaParamsSchema.parse(req.params);
    await mediaService.deleteMediaAsset(req.authSession!.userId, mediaId);
    res.status(200).json({ deleted: true });
  });

  router.get("/", auth, async (req: Request, res: Response) => {
    const media = await mediaService.listMedia(req.authSession!.userId);
    res.status(200).json({ media });
  });

  return router;
}
