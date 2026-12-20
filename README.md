# ZeroForm AI

Multimodal Academic & Campus Operations Workspace (`CBCS Course Planner`, `Student Arrangement`, `Exam Seating Arrangement`, and `Teacher Class Schedule`).

## Repository Structure

- `frontend/` — Next.js App Router, React, TypeScript, and Tailwind CSS application:
  - `frontend/src/app/` — App Router pages, layouts, and API Route Handlers (`api/`)
  - `frontend/src/components/` — Reusable UI primitives (`ui/`) and shared shell (`layout/`)
  - `frontend/src/features/` — Workflow & canvas feature modules (`course-planner/`, `student-arrangement/`, `exam-seating/`, `teacher-schedule/`, `imports/`, `canvas/`)
  - `frontend/src/server/` — Server-only orchestration (`services/`), deterministic engine (`solver/`), and DB/AI adapters (`adapters/`)
  - `frontend/src/schemas/` — Validation schemas
  - `frontend/src/types/` — Shared TypeScript domain contracts
  - `frontend/src/lib/` — Environment contracts (`env.public.ts`, `env.server.ts`) and shared utilities
  - `frontend/tests/` — Automated unit, env, and import-boundary tests
- `backend/` — Reserved for standalone backend workers/services if extracted later (see [`backend/README.md`](backend/README.md))
- `docs/` — Product, architecture, security, and 91-checkpoint execution roadmap

## Required Runtime & Package Manager

- **Node.js:** `24.13.0` LTS (minimum `>=24.0.0`; see [`.nvmrc`](.nvmrc), [`frontend/.nvmrc`](frontend/.nvmrc), and [`frontend/package.json`](frontend/package.json))
- **Package Manager:** `npm@11.6.2` (`>=11.0.0`, pinned via `packageManager` and [`frontend/package-lock.json`](frontend/package-lock.json))

## Local Setup & Clean Install (`frontend/`)

1. **Ensure the pinned Node.js LTS runtime is active:**
   ```bash
   nvm use
   node -v   # v24.13.0
   npm -v    # 11.6.2
   ```
2. **Enter `frontend/` and run a clean install from the lockfile only:**
   ```bash
   cd frontend
   npm ci
   ```
3. **Environment variables:**
   - Copy the placeholder template before starting or overriding configuration:
     ```bash
     cp .env.example .env.local
     ```
   - Public variables (`NEXT_PUBLIC_*`) are safe for browser code; server-only secrets (`DATABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `SESSION_SECRET`) are validated server-side via [`frontend/src/lib/env.server.ts`](frontend/src/lib/env.server.ts) and [`frontend/src/instrumentation.ts`](frontend/src/instrumentation.ts).
   - Never commit `.env` or `.env*.local` files (ignored via [`.gitignore`](.gitignore)).
4. **Run the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

## Verification Scripts (run inside `frontend/`)

- `npm run format:check` — Verify Prettier code formatting across `frontend/` (`npm run format` auto-formats)
- `npm run lint` — Run ESLint (`next/core-web-vitals`, `next/typescript`, strict type imports, `@/*` alias rule)
- `npm run typecheck` — Run TypeScript strict type-checking (`tsc --noEmit` with `strict` + `noUncheckedIndexedAccess`)
- `npm test` — Run unit & bundle-leakage tests (`node --test tests/*.test.ts`)
- `npm run build` — Build the Next.js production bundle
- `npm run check` — Run the full quality gate (`format:check`, `lint`, `typecheck`, `test`, `build`)
- `npm run start` — Serve the built production bundle locally

## Documentation & Checkpoint Plan

See [`docs/README.md`](docs/README.md) for the full 91-checkpoint execution roadmap (`CP-00` through `CP-90`) and [`docs/03-architecture/ARCHITECTURE_DECISION_RECORD.md`](docs/03-architecture/ARCHITECTURE_DECISION_RECORD.md) for Phase 00 architecture decisions.
