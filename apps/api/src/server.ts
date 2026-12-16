import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { createApp } from "./app.js";
import { parseEnv } from "./config/env.js";
import { createDatabaseClient } from "./infrastructure/database.js";
import { createLogger } from "./infrastructure/logger.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

const config = parseEnv(process.env);
const logger = createLogger({ level: config.LOG_LEVEL, nodeEnv: config.NODE_ENV });
const db = createDatabaseClient(config.effectiveDatabaseUrl);

const { app, mcpRuntime, publishingService } = createApp({ config, logger, db });

if (db.prisma) {
  void publishingService
    .reconcileStalePublishing()
    .then((count) => {
      if (count > 0) {
        logger.warn({ reconciledCount: count }, "stale_publishing_reconciled_on_startup");
      }
    })
    .catch((err) => {
      logger.error({ err: err instanceof Error ? err.message : String(err) }, "reconcile_error");
    });
}

const server = app.listen(config.PORT, config.HOST, () => {
  logger.info(
    {
      host: config.HOST,
      port: config.PORT,
      env: config.NODE_ENV,
      mcpEnabled: config.MCP_ENABLED,
    },
    "server_started",
  );
});

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "shutdown_initiated");

  await new Promise<void>((resolve) => {
    server.close((err) => {
      if (err) {
        logger.error({ err: err.message }, "http_server_close_error");
      }
      resolve();
    });
  });

  await mcpRuntime.close();
  await db.disconnect();
  logger.info("shutdown_complete");
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
