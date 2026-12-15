import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { describe, expect, it } from "vitest";
import { createDatabaseClient } from "../../src/infrastructure/database.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

const testDbUrl = process.env["TEST_DATABASE_URL"] ?? process.env["DATABASE_URL"];

describe("Live PostgreSQL Integration", () => {
  it.skipIf(!testDbUrl)(
    "connects to dedicated test database, queries migrated schema, and disconnects cleanly",
    async () => {
      const db = createDatabaseClient(testDbUrl);
      try {
        const status = await db.checkReadiness(5_000);
        expect(status).toBe("up");
        expect(db.prisma).not.toBeNull();
        const rows = await db.prisma!.systemMetadata.findMany();
        expect(Array.isArray(rows)).toBe(true);
      } finally {
        await db.disconnect();
      }
    },
  );
});
