# 04 — Local Setup Guide

## Prerequisites

- **Node.js `>=22.0.0`** and **npm `>=10.0.0`**
- **PostgreSQL 16+** (via Docker Desktop or local native PostgreSQL / Neon free database)

## Option A — Non-Docker Local Workflow

1. Copy environment file:
   ```bash
   cp .env.example .env
   ```
2. Update `DATABASE_URL` in `.env` to point to your PostgreSQL instance.
3. Install dependencies and generate Prisma Client:
   ```bash
   npm ci
   npm run db:generate
   ```
4. Apply database migrations:
   ```bash
   npm run db:migrate
   ```
5. Start both API (`http://127.0.0.1:3000`) and Web (`http://127.0.0.1:5173`):
   ```bash
   npm run dev
   ```

## Option B — Docker Compose Workflow

```bash
docker compose up --build
```

Services bind strictly to `127.0.0.1` (`postgres:5432`, `api:3000`, `web:5173`).

## Available Root Scripts

- `npm run dev` — Run API (`tsx watch`) and Vite dev server concurrently.
- `npm run build` — Build `shared`, `api`, and `web` production bundles.
- `npm run start` — Start compiled API (`node apps/api/dist/server.js`).
- `npm run lint` / `npm run lint:fix` — Run ESLint across the repository.
- `npm run format` / `npm run format:check` — Run Prettier.
- `npm run typecheck` — Run `tsc --noEmit` across all workspaces.
- `npm run test` / `npm run test:coverage` — Run Vitest workspace tests.
- `npm run db:generate` / `npm run db:migrate` / `npm run db:studio` — Prisma CLI tasks.
- `npm run check` — Run `format:check`, `lint`, `typecheck`, `test`, and `build`.
