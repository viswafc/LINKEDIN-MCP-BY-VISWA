import { PublicationStatusSchema, PublishRequestSchema } from "@linkedin-mcp/shared";
import { Router, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import type { AppConfig } from "../../config/env.js";
import { requireCsrf, requireSession } from "../../middleware/requireAuth.js";
import type { AuthService } from "../auth/auth.service.js";
import type { PublishingService } from "./publishing.service.js";

const PublicationIdSchema = z.object({ publicationId: z.string().uuid() });
const ListQuerySchema = z.object({
  status: PublicationStatusSchema.optional(),
  linkedAccountId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export function createPublishingRouter(
  publishingService: PublishingService,
  authService: AuthService,
  config: AppConfig,
): Router {
  const router = Router();
  const auth = requireSession(authService);

  const publishLimiter = rateLimit({
    windowMs: 15 * 60_000,
    max: config.NODE_ENV === "test" ? 100 : config.PUBLICATION_RATE_LIMIT,
    standardHeaders: true,
    legacyHeaders: false,
  });

  router.post("/", auth, requireCsrf, publishLimiter, async (req: Request, res: Response) => {
    const body = PublishRequestSchema.parse(req.body);
    const publication = await publishingService.publishApprovedDraft({
      userId: req.authSession!.userId,
      approvalId: body.approvalId,
      idempotencyKey: body.idempotencyKey,
      ...(req.correlationId ? { correlationId: req.correlationId } : {}),
    });
    res.status(publication.status === "PUBLISHED" ? 201 : 200).json({ publication });
  });

  router.get("/", auth, async (req: Request, res: Response) => {
    const query = ListQuerySchema.parse(req.query);
    const publications = await publishingService.listPublications(req.authSession!.userId, {
      ...(query.status ? { status: query.status } : {}),
      ...(query.linkedAccountId ? { linkedAccountId: query.linkedAccountId } : {}),
      ...(query.limit !== undefined ? { limit: query.limit } : {}),
      ...(query.offset !== undefined ? { offset: query.offset } : {}),
    });
    res.status(200).json({ publications });
  });

  router.get("/:publicationId", auth, async (req: Request, res: Response) => {
    const { publicationId } = PublicationIdSchema.parse(req.params);
    const publication = await publishingService.getPublication(
      req.authSession!.userId,
      publicationId,
    );
    res.status(200).json({ publication });
  });

  return router;
}
