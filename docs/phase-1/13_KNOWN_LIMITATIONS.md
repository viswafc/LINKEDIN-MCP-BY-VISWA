# 13 — Known Limitations & Technical Debt

1. **No Local PostgreSQL / Docker Runtime:** Live DB connectivity, `prisma migrate deploy`, and `docker compose up` could not be executed on this machine.
2. **Prettier Format Check Not Yet Run After Final Docs:** Run `npm run format` / `npm run check` at milestone end.
3. **3 High-Severity Transitive `npm audit` Advisories:** Reported during `npm install`; inspect `npm audit` details before production deployment (do not run blind `--force` upgrades).
4. **No Authentication / LinkedIn Features:** By Phase 1 design, user auth, LinkedIn OAuth, drafts, approvals, publishing, and scheduling are not implemented yet.
5. **Remote CI Unverified:** `.github/workflows/ci.yml` has not executed on GitHub yet.
