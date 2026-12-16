/* global process */
import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const envExamplePath = path.join(root, ".env.example");
const envPath = path.join(root, ".env");

if (!fs.existsSync(envPath)) {
  let content = fs.readFileSync(envExamplePath, "utf8");
  content = content
    .replace(/^SESSION_SECRET=$/m, `SESSION_SECRET=${randomBytes(32).toString("hex")}`)
    .replace(/^JWT_SIGNING_SECRET=$/m, `JWT_SIGNING_SECRET=${randomBytes(32).toString("hex")}`)
    .replace(
      /^CREDENTIAL_ENCRYPTION_KEY=$/m,
      `CREDENTIAL_ENCRYPTION_KEY=${randomBytes(32).toString("base64")}`,
    );
  fs.writeFileSync(envPath, content, { encoding: "utf8", mode: 0o600 });
  process.stdout.write("Created .env from .env.example with local cryptographic secrets.\n");
} else {
  process.stdout.write(".env already exists; leaving local configuration untouched.\n");
}

execSync("npm run db:generate", { stdio: "inherit" });
execSync("npm run build", { stdio: "inherit" });
process.stdout.write(
  "Setup finished. Configure DATABASE_URL in .env if needed, then run npm run db:migrate:deploy and npm run doctor.\n",
);
