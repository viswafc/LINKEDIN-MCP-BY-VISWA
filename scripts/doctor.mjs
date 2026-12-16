/* global process */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const checks = [];

function addCheck(name, ok, detail) {
  checks.push({ name, ok, detail });
}

const nodeMajor = Number(process.versions.node.split(".")[0]);
addCheck("Node.js >= 22", nodeMajor >= 22, `Detected v${process.versions.node}`);

const envPath = path.join(root, ".env");
const envExists = fs.existsSync(envPath);
addCheck(".env file present", envExists, envExists ? ".env found" : "Run npm run setup");

if (envExists) {
  const raw = fs.readFileSync(envPath, "utf8");
  for (const key of [
    "DATABASE_URL",
    "SESSION_SECRET",
    "JWT_SIGNING_SECRET",
    "CREDENTIAL_ENCRYPTION_KEY",
  ]) {
    const match = raw.match(new RegExp(`^${key}=(.*)$`, "m"));
    const val = match?.[1]?.trim() ?? "";
    addCheck(
      `Env ${key}`,
      val.length >= 12,
      val.length >= 12 ? "Configured" : "Missing or too short",
    );
  }
}

try {
  execSync("pg_isready -h 127.0.0.1 -p 5432", { stdio: "ignore" });
  addCheck("PostgreSQL (127.0.0.1:5432)", true, "Accepting connections");
} catch {
  addCheck("PostgreSQL (127.0.0.1:5432)", false, "Unavailable or pg_isready not on PATH");
}

const prismaClientExists = fs.existsSync(path.join(root, "node_modules/.prisma/client"));
addCheck(
  "Prisma Client generated",
  prismaClientExists,
  prismaClientExists ? "Ready" : "Run npm run db:generate",
);

let failed = 0;
for (const item of checks) {
  const prefix = item.ok ? "[PASS]" : "[FAIL]";
  process.stdout.write(`${prefix} ${item.name}: ${item.detail}\n`);
  if (!item.ok) failed += 1;
}

if (failed > 0) {
  process.exitCode = 1;
}
