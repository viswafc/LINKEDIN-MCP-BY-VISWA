/* global process, fetch */
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    url: { type: "string", short: "u" },
  },
});

const baseUrl = (values.url ?? process.env["DEPLOYED_BASE_URL"] ?? "").replace(/\/$/, "");
if (!baseUrl || !baseUrl.startsWith("https://")) {
  process.stderr.write(
    "Usage: node scripts/verify-deployed.mjs --url https://your-host.example.com\n",
  );
  process.exit(1);
}

async function checkJson(path, expectedStatus) {
  const res = await fetch(`${baseUrl}${path}`, { redirect: "manual" });
  if (res.status !== expectedStatus) {
    throw new Error(`${path} returned HTTP ${res.status}, expected ${expectedStatus}`);
  }
  const body = await res.json();
  return { status: res.status, body };
}

async function main() {
  const live = await checkJson("/health/live", 200);
  const ready = await checkJson("/health/ready", 200);
  if (ready.body?.checks?.database !== "up") {
    throw new Error("Database readiness check did not report database=up");
  }

  const prm = await checkJson("/.well-known/oauth-protected-resource/mcp", 200);
  const asMeta = await checkJson("/.well-known/oauth-authorization-server", 200);
  const jwks = await checkJson("/.well-known/jwks.json", 200);
  if (!Array.isArray(jwks.body?.keys) || jwks.body.keys.length === 0) {
    throw new Error("JWKS endpoint returned no signing keys");
  }

  const mcpChallenge = await fetch(`${baseUrl}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
  });
  if (mcpChallenge.status !== 401) {
    throw new Error(`Expected 401 challenge on unauthenticated /mcp, got ${mcpChallenge.status}`);
  }

  const uiRes = await fetch(`${baseUrl}/`);
  if (!uiRes.ok) {
    throw new Error(`Expected 200 on web landing page /, got ${uiRes.status}`);
  }

  process.stdout.write(
    `${JSON.stringify(
      {
        status: "PASS",
        baseUrl,
        liveStatus: live.status,
        database: "up",
        issuer: asMeta.body.issuer,
        resource: prm.body.resource,
        jwksKeys: jwks.body.keys.length,
        mcpChallengeStatus: mcpChallenge.status,
        webStatus: uiRes.status,
      },
      null,
      2,
    )}\n`,
  );
}

main().catch((err) => {
  process.stderr.write(
    `Deployed verification failed: ${err instanceof Error ? err.message : String(err)}\n`,
  );
  process.exit(1);
});
