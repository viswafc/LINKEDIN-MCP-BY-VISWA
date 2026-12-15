import { Router, type Request, type Response } from "express";
import { APP_NAME, type HealthLiveResponse, type HealthReadyResponse } from "@linkedin-mcp/shared";
import type { DatabaseClient } from "../../infrastructure/database.js";

export function createHealthRouter(db: DatabaseClient): Router {
  const router = Router();

  router.get("/live", (_req: Request, res: Response) => {
    const payload: HealthLiveResponse = {
      status: "ok",
      service: APP_NAME,
      timestamp: new Date().toISOString(),
    };
    res.status(200).json(payload);
  });

  router.get("/ready", async (_req: Request, res: Response) => {
    const dbStatus = await db.checkReadiness(2_000);
    const isReady = dbStatus === "up";
    const payload: HealthReadyResponse = {
      status: isReady ? "ready" : "not_ready",
      checks: {
        database: dbStatus,
      },
      timestamp: new Date().toISOString(),
    };

    res.status(isReady ? 200 : 503).json(payload);
  });

  return router;
}
