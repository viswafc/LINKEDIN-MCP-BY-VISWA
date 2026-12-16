/* global process, console */
import "dotenv/config";
import { parseEnv } from "../apps/api/dist/config/env.js";

function main() {
  const config = parseEnv(process.env);
  if (config.NODE_ENV !== "production") {
    throw new Error(`Expected NODE_ENV=production, got "${config.NODE_ENV}"`);
  }
  if (config.EMAIL_DELIVERY_MODE === "disabled") {
    console.warn("[WARN] EMAIL_DELIVERY_MODE=disabled; verification/reset emails will not send.");
  }
  if (config.LINKEDIN_LIVE_PUBLISH_ENABLED) {
    console.warn("[WARN] LINKEDIN_LIVE_PUBLISH_ENABLED=true; real LinkedIn publishing is armed.");
  }
  process.stdout.write(
    `${JSON.stringify({
      status: "ok",
      nodeEnv: config.NODE_ENV,
      issuer: config.effectiveIssuerUrl,
      mcpResource: config.effectiveMcpResourceUrl,
      oauthAlg: config.OAUTH_SIGNING_ALG,
      emailMode: config.EMAIL_DELIVERY_MODE,
      mcpRequireAuth: config.MCP_REQUIRE_AUTH,
      livePublishEnabled: config.LINKEDIN_LIVE_PUBLISH_ENABLED,
    })}\n`,
  );
}

main();
