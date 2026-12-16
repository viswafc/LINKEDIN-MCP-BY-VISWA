# GitHub CI Verification (Phase 3)

**Branch:** `feat/phase-3-linkedin-publishing-engine`  
**Pull Request:** https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA/pull/3

## Workflow Configuration

- Workflow `.github/workflows/ci.yml` executes `npm run test:coverage` against PostgreSQL 16 service container, enforcing `vitest.config.ts` thresholds (`statements >= 90%`, `branches >= 85%`) with `NODE_ENV: test` and no live LinkedIn publishing credentials or flags enabled.
- Earlier commits `b28cafd` (Run `49731578016`) and `ad01d8d` (Run `49732107446`) passed both `Quality, Build, Migrations & Tests` and `Secret Scan` (`gitleaks`).
- Final verification push triggers a fresh PR #3 run enforcing the `>= 90%` statement / `>= 85%` branch CI gate.
