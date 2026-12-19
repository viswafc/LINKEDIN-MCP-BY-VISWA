import {
  CreateDraftRequestSchema,
  RestoreDraftVersionRequestSchema,
  UpdateDraftRequestSchema,
} from "@linkedin-mcp/shared";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { requireCsrf, requireSession } from "../../middleware/requireAuth.js";
import type { AuthService } from "../auth/auth.service.js";
import type { DraftService } from "./draft.service.js";

const DraftIdSchema = z.object({ draftId: z.string().uuid() });
const VersionParamsSchema = z.object({
  draftId: z.string().uuid(),
  versionId: z.string().uuid(),
});
const ListQuerySchema = z.object({
  status: z.enum(["ACTIVE", "ARCHIVED"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export function createDraftRouter(draftService: DraftService, authService: AuthService): Router {
  const router = Router();
  const auth = requireSession(authService);

  router.post("/", auth, requireCsrf, async (req: Request, res: Response) => {
    const body = CreateDraftRequestSchema.parse(req.body);
    const draft = await draftService.createDraft({
      userId: req.authSession!.userId,
      linkedAccountId: body.linkedAccountId,
      text: body.text,
      visibility: body.visibility,
      ...(body.mediaAssetId !== undefined ? { mediaAssetId: body.mediaAssetId } : {}),
      ...(body.mediaAssetIds !== undefined ? { mediaAssetIds: body.mediaAssetIds } : {}),
      ...(body.mediaAttachments !== undefined ? { mediaAttachments: body.mediaAttachments } : {}),
      ...(req.correlationId ? { correlationId: req.correlationId } : {}),
    });
    res.status(201).json({ draft });
  });

  router.get("/", auth, async (req: Request, res: Response) => {
    const query = ListQuerySchema.parse(req.query);
    const drafts = await draftService.listDrafts(req.authSession!.userId, {
      ...(query.status ? { status: query.status } : {}),
      ...(query.limit !== undefined ? { limit: query.limit } : {}),
      ...(query.offset !== undefined ? { offset: query.offset } : {}),
    });
    res.status(200).json({ drafts });
  });

  router.get("/:draftId", auth, async (req: Request, res: Response) => {
    const { draftId } = DraftIdSchema.parse(req.params);
    const draft = await draftService.getDraft(req.authSession!.userId, draftId);
    res.status(200).json({ draft });
  });

  router.patch("/:draftId", auth, requireCsrf, async (req: Request, res: Response) => {
    const { draftId } = DraftIdSchema.parse(req.params);
    const body = UpdateDraftRequestSchema.parse(req.body);
    const draft = await draftService.updateDraft({
      userId: req.authSession!.userId,
      draftId,
      ...(body.linkedAccountId !== undefined ? { linkedAccountId: body.linkedAccountId } : {}),
      ...(body.text !== undefined ? { text: body.text } : {}),
      ...(body.visibility !== undefined ? { visibility: body.visibility } : {}),
      ...(body.mediaAssetId !== undefined ? { mediaAssetId: body.mediaAssetId } : {}),
      ...(body.mediaAssetIds !== undefined ? { mediaAssetIds: body.mediaAssetIds } : {}),
      ...(body.mediaAttachments !== undefined ? { mediaAttachments: body.mediaAttachments } : {}),
      expectedVersionCount: body.expectedVersionCount,
      ...(req.correlationId ? { correlationId: req.correlationId } : {}),
    });
    res.status(200).json({ draft });
  });

  router.delete("/:draftId", auth, requireCsrf, async (req: Request, res: Response) => {
    const { draftId } = DraftIdSchema.parse(req.params);
    const archiveOnly = req.query["archive"] === "true";
    const result = await draftService.archiveOrDeleteDraft({
      userId: req.authSession!.userId,
      draftId,
      archiveOnly,
      ...(req.correlationId ? { correlationId: req.correlationId } : {}),
    });
    res.status(200).json(result);
  });

  router.get("/:draftId/versions", auth, async (req: Request, res: Response) => {
    const { draftId } = DraftIdSchema.parse(req.params);
    const versions = await draftService.listVersions(req.authSession!.userId, draftId);
    res.status(200).json({ versions });
  });

  router.get("/:draftId/versions/:versionId", auth, async (req: Request, res: Response) => {
    const { draftId, versionId } = VersionParamsSchema.parse(req.params);
    const version = await draftService.getVersion(req.authSession!.userId, draftId, versionId);
    res.status(200).json({ version });
  });

  router.post("/:draftId/restore", auth, requireCsrf, async (req: Request, res: Response) => {
    const { draftId } = DraftIdSchema.parse(req.params);
    const body = RestoreDraftVersionRequestSchema.parse(req.body);
    const draft = await draftService.restoreVersion({
      userId: req.authSession!.userId,
      draftId,
      versionId: body.versionId,
      expectedVersionCount: body.expectedVersionCount,
      ...(req.correlationId ? { correlationId: req.correlationId } : {}),
    });
    res.status(200).json({ draft });
  });

  return router;
}
