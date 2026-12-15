/* global process */
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.resolve(__dirname, "../.env");

if (!fs.existsSync(envPath)) {
  process.stderr.write(
    "Missing .env file. Copy .env.example or run scripts/setup-local-db.ps1 first.\n",
  );
  process.exit(1);
}

let content = fs.readFileSync(envPath, "utf8");

function ensureVar(name, generator) {
  const regex = new RegExp(`^${name}=(.*)$`, "m");
  const match = content.match(regex);
  if (match && match[1] && match[1].trim().length >= 32) {
    return false;
  }
  const value = generator();
  if (match) {
    content = content.replace(regex, `${name}=${value}`);
  } else {
    content = `${content.trimEnd()}\n${name}=${value}\n`;
  }
  return true;
}

const updated = [
  ensureVar("SESSION_SECRET", () => randomBytes(32).toString("hex")),
  ensureVar("JWT_SIGNING_SECRET", () => randomBytes(32).toString("hex")),
  ensureVar("CREDENTIAL_ENCRYPTION_KEY", () => randomBytes(32).toString("base64")),
];

if (updated.some(Boolean)) {
  fs.writeFileSync(envPath, content, "utf8");
  process.stdout.write(
    "Generated missing cryptographic keys and wrote them to .env (not printed).\n",
  );
} else {
  process.stdout.write("All cryptographic keys already present in .env.\n");
}
