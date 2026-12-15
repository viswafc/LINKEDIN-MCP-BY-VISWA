# 09 — Security Baseline

## Implemented Controls

- **HTTP Headers:** `helmet` with CSP `default-src 'self'`; `x-powered-by` disabled.
- **CORS:** Strict origin allowlist (`CORS_ALLOWED_ORIGINS`); wildcard `*` blocked in production by `parseEnv()`.
- **Payload & Rate Limits:** `express.json({ limit: BODY_SIZE_LIMIT })` (`100kb` default, tested `413`); `express-rate-limit` (`120` req/min default).
- **MCP Transport Protection:** `hostHeaderValidation` + `originValidation` on `/mcp`; `MCP_ENABLED=true` rejected in `NODE_ENV=production`.
- **Log & Error Redaction:** Pino redacts authorization headers, cookies, tokens, secrets, and DB URLs; `parseEnv()` errors never echo raw values.

## Remaining Limitations Until Phase 2/4

- No user accounts, web sessions, or OAuth 2.1 bearer auth on `/mcp` (Phase 2 & 4).
- No LinkedIn OAuth or AES-256-GCM token vault yet (Phase 2).
- No human approval workflow or publishing endpoints yet (Phase 3).
