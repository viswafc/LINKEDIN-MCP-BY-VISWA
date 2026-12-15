# 08 — Frontend Foundation

## Implementation

- **Stack:** React 19, Vite 6, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`).
- **Layout:** [AppLayout.tsx](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/apps/web/src/layouts/AppLayout.tsx) provides accessible semantic landmarks (`header`, `nav[aria-label="Primary navigation"]`, `main`, `footer` with non-affiliation disclaimer).
- **Landing Page:** [LandingPage.tsx](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/apps/web/src/pages/LandingPage.tsx) displays project identity, mission, supported AI targets, planned capabilities (explicitly badged with future phases), and live backend + PostgreSQL connectivity via [systemApi.ts](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/apps/web/src/services/systemApi.ts).
- **Guardrails:** Zero fake login forms, zero fake LinkedIn connect buttons, zero fabricated metrics.
