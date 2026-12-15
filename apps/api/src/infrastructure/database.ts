import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import type { DatabaseCheckStatus } from "@linkedin-mcp/shared";
import { Pool } from "pg";

export interface DatabaseClient {
  prisma: PrismaClient | null;
  checkReadiness(timeoutMs?: number): Promise<DatabaseCheckStatus>;
  disconnect(): Promise<void>;
}

export function createDatabaseClient(connectionString: string | undefined): DatabaseClient {
  if (!connectionString) {
    return {
      prisma: null,
      async checkReadiness(): Promise<DatabaseCheckStatus> {
        return "not_configured";
      },
      async disconnect(): Promise<void> {
        // No active pool to close.
      },
    };
  }

  const pool = new Pool({
    connectionString,
    max: 10,
    connectionTimeoutMillis: 2_000,
    idleTimeoutMillis: 30_000,
  });

  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  return {
    prisma,
    async checkReadiness(timeoutMs = 2_000): Promise<DatabaseCheckStatus> {
      try {
        await Promise.race([
          prisma.$queryRaw`SELECT 1`,
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("Database readiness timeout")), timeoutMs),
          ),
        ]);
        return "up";
      } catch {
        return "down";
      }
    },
    async disconnect(): Promise<void> {
      await prisma.$disconnect();
      await pool.end();
    },
  };
}
