import { CreateScheduleRequestSchema, RescheduleRequestSchema } from "@linkedin-mcp/shared";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { requireCsrf, requireSession } from "../../middleware/requireAuth.js";
import type { AuthService } from "../auth/auth.service.js";
import type { SchedulingService } from "./scheduling.service.js";

const ScheduleParamsSchema = z.object({ scheduleId: z.string().uuid() });
const CalendarQuerySchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export function createSchedulingRouter(
  schedulingService: SchedulingService,
  authService: AuthService,
): Router {
  const router = Router();
  const auth = requireSession(authService);

  router.post("/", auth, requireCsrf, async (req: Request, res: Response) => {
    const body = CreateScheduleRequestSchema.parse(req.body);
    const schedule = await schedulingService.schedulePost({
      userId: req.authSession!.userId,
      approvalId: body.approvalId,
      scheduledForUtc: body.scheduledForUtc,
      timezone: body.timezone,
      ...(req.correlationId ? { correlationId: req.correlationId } : {}),
    });
    res.status(201).json({ schedule });
  });

  router.get("/calendar", auth, async (req: Request, res: Response) => {
    const query = CalendarQuerySchema.parse(req.query);
    const calendar = await schedulingService.getCalendar(req.authSession!.userId, {
      ...(query.from ? { from: query.from } : {}),
      ...(query.to ? { to: query.to } : {}),
    });
    res.status(200).json(calendar);
  });

  router.patch("/:scheduleId", auth, requireCsrf, async (req: Request, res: Response) => {
    const { scheduleId } = ScheduleParamsSchema.parse(req.params);
    const body = RescheduleRequestSchema.parse(req.body);
    const schedule = await schedulingService.reschedulePost({
      userId: req.authSession!.userId,
      scheduleId,
      approvalId: body.approvalId,
      scheduledForUtc: body.scheduledForUtc,
      timezone: body.timezone,
      ...(req.correlationId ? { correlationId: req.correlationId } : {}),
    });
    res.status(200).json({ schedule });
  });

  router.post("/:scheduleId/cancel", auth, requireCsrf, async (req: Request, res: Response) => {
    const { scheduleId } = ScheduleParamsSchema.parse(req.params);
    const schedule = await schedulingService.cancelSchedule({
      userId: req.authSession!.userId,
      scheduleId,
      ...(req.correlationId ? { correlationId: req.correlationId } : {}),
    });
    res.status(200).json({ schedule });
  });

  return router;
}
