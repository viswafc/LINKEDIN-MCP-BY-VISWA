# QA Verification Matrices — LINKEDIN MCP BY VISWA

**Audit Date:** 2026-12-16  
**Branch:** `feat/phase-8-public-distribution` (PR #8)  
**Safety Mode:** `LINKEDIN_LIVE_PUBLISH_ENABLED=false` (`NODE_ENV=test` test server with mocked LinkedIn OAuth, publishing, media, and in-memory email outbox)

---

## 1. Automated Browser E2E Matrix (`npm run test:e2e`)

Executed with Playwright Chromium (`playwright.config.ts`, `e2e/tests/product-qa.spec.ts`) against compiled `apps/api/dist/app.js` via `e2e/test-server.mjs` and Vite dev server (`http://127.0.0.1:5173`):

| Workflow Area                          | Verified Scenarios                                                                                                                                                                           | Result                |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Public Landing & Theme                 | Landing page render, dark/light theme toggle, `localStorage` reload persistence                                                                                                              | `PASS`                |
| Responsive Viewports                   | Zero horizontal overflow (`scrollWidth <= clientWidth`) at `375x812`, `390x844`, `768x1024`, `1366x768`, `1920x1080`                                                                         | `PASS`                |
| Accessibility (`@axe-core/playwright`) | Zero critical or serious WCAG violations on public dark/light views and authenticated workspace                                                                                              | `FIXED AND RETESTED`  |
| Integrations & OpenAPI                 | `/integrations` catalog cards, MCP client snippet generator, copy action                                                                                                                     | `PASS`                |
| Authentication Lifecycle               | Register user, email verification via `/__test/emails`, sign out, invalid login rejection, valid login, session reload persistence, disposable user deletion (`DELETE /api/v1/auth/account`) | `PASS`                |
| LinkedIn Account Lifecycle (Mocked)    | Mocked OAuth consent (`/__test/linkedin-consent`), callback redirect, `CONNECTED` status, disconnect, reconnect                                                                              | `MOCKED VERIFICATION` |
| Drafts, Preview & Approval Gate        | Unicode/multiline draft creation, exact preview, SHA-256 human approval modal, mocked publish, publication history                                                                           | `MOCKED VERIFICATION` |
| Scheduling & Calendar                  | Week/month calendar toggle, schedule post with local timezone conversion, `/__test/tick-scheduler` worker execution to `COMPLETED`                                                           | `FIXED AND RETESTED`  |
| Media Pipeline                         | Synthetic PNG upload, validation, `READY` asset state                                                                                                                                        | `MOCKED VERIFICATION` |
| Runtime Telemetry                      | Zero uncaught `pageerror`, zero `console.error`, zero unexpected HTTP 5xx responses during E2E suite                                                                                         | `PASS`                |

---

## 2. Live Local API Latency & Health Measurements (`e2e/test-server.mjs`)

| Endpoint                          | HTTP Status | Measured Latency | Payload Size | Notes                             |
| --------------------------------- | ----------- | ---------------- | ------------ | --------------------------------- |
| `GET /health/live`                | `200`       | `93ms`           | `88 B`       | Liveness probe                    |
| `GET /health/ready`               | `200`       | `223ms`          | `84 B`       | Live PostgreSQL readiness check   |
| `GET /api/v1/system/info`         | `200`       | `21ms`           | `902 B`      | Runtime metadata & capabilities   |
| `GET /api/v1/system/integrations` | `200`       | `58ms`           | `4,947 B`    | AI platform compatibility catalog |
| `GET /api/v1/system/metrics`      | `200`       | `256ms`          | `219 B`      | Privacy-safe aggregate counts     |
| `GET /api/v1/openapi.json`        | `200`       | `15ms`           | `2,398 B`    | OpenAPI 3.1 core contract         |

> **OpenAPI Scope Note:** `/api/v1/openapi.json` documents core publishing, scheduling, media, and system endpoints (`/health/live`, `/health/ready`, `/api/v1/system/info`, `/api/v1/system/integrations`, `/api/v1/drafts`, `/api/v1/drafts/{draftId}/preview`, `/api/v1/drafts/{draftId}/approvals`, `/api/v1/publications`, `/api/v1/schedules`, `/api/v1/schedules/calendar`, `/api/v1/media/initialize`). Secondary routes (`/auth/*`, `/linkedin/*`, `/oauth/*`, `/system/integrations/config`, `/system/metrics`) are verified via Vitest integration suites and Playwright E2E tests.

---

## 3. Authenticated MCP Tool Inventory (`21` Tools)

All `21` MCP tools are registered on the local-only Streamable HTTP server (`/mcp`) and verified across `mcp.test.ts`, `mcp.phase4.live.test.ts`, and `phase6.live.test.ts`:

| Category              | Tools                                                                                                                         | Security / Isolation Boundary                                                                         |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| System & Account      | `get_system_info`, `get_service_status`, `get_account_info`, `check_permissions`                                              | Read-only; no plaintext tokens or secrets exposed                                                     |
| Drafts & Media Read   | `list_drafts`, `get_draft`, `get_draft_versions`, `preview_post`, `list_media_assets`                                         | Scoped to authenticated tenant (`userId`)                                                             |
| Draft Mutations       | `create_draft`, `update_draft`, `delete_draft`                                                                                | Zod schema validation + tenant ownership check                                                        |
| Approval & Publishing | `request_publication_approval`, `get_approval_status`, `publish_approved_post`, `get_publication_status`, `list_publications` | AI clients cannot self-approve; requires valid SHA-256 human approval; live LinkedIn publish disabled |
| Scheduling & Calendar | `schedule_post`, `reschedule_post`, `cancel_scheduled_post`, `get_content_calendar`                                           | Durable scheduling approval bound to exact content, account, visibility, and scheduled UTC time       |

---

## 4. Defects Discovered & Fixed During Browser QA

1. **WCAG 2.1 A `label-content-name-mismatch` (Serious) in `apps/web/src/layouts/AppLayout.tsx`**
   - **Cause:** The theme toggle button displayed `"Dark Mode"` / `"Light Mode"` while setting `aria-label="Toggle color theme"`, causing a mismatch between visible text and accessible name.
   - **Fix:** Removed overriding `aria-label`, added `aria-pressed={dark}` and `title="Toggle color theme"`. Updated `apps/web/tests/CalendarAndIntegrations.test.tsx`.
   - **Verification:** Re-ran `npm run test:e2e` with `@axe-core/playwright`; 0 critical/serious violations across light and dark modes.

2. **Timezone Offset Bug in `apps/web/src/pages/CalendarAndMediaPage.tsx`**
   - **Cause:** `toISOString().slice(0, 16)` formatted UTC timestamps into `<input type="datetime-local">`, placing default future times in the past on positive-offset timezones (e.g., `UTC+05:30`).
   - **Fix:** Implemented `toLocalDateTimeInput(date)` using local year/month/day/hours/minutes for both `scheduledLocalDate` and `rescheduleLocalDate`.
   - **Verification:** Re-ran `npm run test:e2e` scheduling workflow cleanly to `COMPLETED` status.

---

## 5. Security & CI Integration Summary

- **CI E2E Gate (`.github/workflows/ci.yml`):** Added Playwright Chromium installation and `npm run test:e2e` with `TEST_DATABASE_URL` plus failure report artifact upload (`playwright-report/`).
- **Artifact Hygiene (`.gitignore`):** Ignored `playwright-report/`, `blob-report/`, `playwright/.cache/`, `artifacts/qa/`, keeping `.env` and QA screenshots out of Git.
- **Safety Boundaries Preserved:** `LINKEDIN_LIVE_PUBLISH_ENABLED=false`, public MCP disabled, `gitleaks` secret scanning active in CI, `npm audit` reporting `0` vulnerabilities.
