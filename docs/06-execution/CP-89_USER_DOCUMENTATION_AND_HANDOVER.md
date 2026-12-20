# CP-89 — User Documentation & Handover Guide

**Date:** 2026-12-20  
**Branch:** `feat/frontend-p02-p07` (merged to `main` at `7196c92`)  
**Stack:** Next.js 15.3.2 (App Router), React 19.1, TypeScript 5.8, Tailwind CSS 4.1, Zod 4.6, Node.js `>=24.0.0` (`24.13.0` LTS), `npm@11.6.2`

---

## 1. Local Setup Guide

1. **Install pinned Node.js LTS & verify versions:**
   ```bash
   nvm use
   node -v   # v24.13.0 (minimum >=24.0.0)
   npm -v    # 11.6.2 (minimum >=11.0.0)
   ```
2. **Clean install from lockfile inside `frontend/`:**
   ```bash
   cd frontend
   npm ci
   ```
3. **Copy environment template:**
   ```bash
   cp .env.example .env.local
   ```
4. **Start development or production server:**
   ```bash
   # Development
   npm run dev          # http://localhost:3000

   # Production build & local preview (use -p 3005 if port 3000 is busy)
   npm run build
   npm run start -- -p 3005
   ```
5. **Run the full quality gate:**
   ```bash
   npm run check        # format:check && lint && typecheck && test && build
   ```

---

## 2. Environment Variable Guide

ZeroForm AI runs out-of-the-box in **Local Demo Mode** with no external credentials required.

| Scope | Variable | Purpose |
| --- | --- | --- |
| **Public (browser-safe)** | `NEXT_PUBLIC_APP_URL` | Base URL for canonical links |
| **Public (browser-safe)** | `NEXT_PUBLIC_DEMO_MODE` | `true` for offline synthetic demo mode; `false` enforces auth fail-closed |
| **Server-only** | `DATABASE_URL` | PostgreSQL / Supabase connection string (when persistence adapter is enabled) |
| **Server-only** | `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase admin key (never exposed to browser bundles) |
| **Server-only** | `GEMINI_API_KEY` | Optional AI provider key for rule interpretation / extraction |
| **Server-only** | `SESSION_SECRET` | Required in non-demo production environments |

See `frontend/.env.example`, `frontend/.env.production.example`, and `docs/05-operations/DEPLOYMENT_RUNBOOK.md`. Never commit `.env` or `.env*.local` files.

---

## 3. Workflow User Guide

### Platform Entry & Data Intake
- **Landing (`/`)** — Product overview and entry links to the workspace dashboard.
- **Dashboard (`/workspace`)** — Lists sample and saved workspaces with lifecycle badges (`DRAFT`, `GENERATED`, `VALIDATED`, etc.) and workflow filters.
- **Create Workspace (`/workspace/new`)** — Choose a workflow and input mode (`Sample Dataset`, `CSV Import`, or `Manual Entry`).
- **CSV Import & Mapping (`/workspace/imports`)** — Download workflow-specific CSV templates, upload unfamiliar CSV files, map headers to schema-required fields, and inspect duplicate/format errors **before** importing.
- **Manual Entry (`/workspace/manual`)** — Add and validate rooms, time slots, courses, candidates, students, and faculty directly with inline Zod validation.

### Four Core Workflows
1. **CBCS Course Planner (`/workspace/course-planner`)** — Generate conflict-free weekly course timetables; view in `Weekly Grid` or `List & Edit`; adjust room/slot assignments and lock individual courses.
2. **Exam Seating Arrangement (`/workspace/exam-seating`)** — Generate cohort-separated seating plans across rooms; block/unblock physical seats; lock candidate allocations; review unseated warnings.
3. **Student Arrangement (`/workspace/student-arrangement`)** — Group students into balanced skill-diverse pods; move students between teams; lock teams; monitor team size bounds.
4. **Teacher Class Schedule (`/workspace/teacher-schedule`)** — Generate faculty timetables respecting availability and workload limits; filter by faculty member; inspect overlap/availability flags.

### Shared Workbench Controls (All 4 Workflows)
- **Undo, Redo & Change History** — Multi-step bounded undo/redo stack for manual edits; newest-first `Session Activity` feed; persisted `Saved Version History` (`v1..vN`) with snapshot **Restore**.
- **Export & Print Preview** — Click **Export Preview** to inspect workspace version (`vN`), export date (UTC), row count, SHA-256 checksum prefix, workflow-specific CSV column badges & parsed table, `ICS Calendar`, and `Print Sheet HTML` preview. Print directly with `@media print` styling that hides navigation chrome and avoids mid-row page splits.

---

## 4. API Reference (`/api/v1/*`)

All Route Handlers return a standard JSON envelope (`{ data, error, meta }`) and validate inputs with Zod:

| Method | Route | Description |
| --- | --- | --- |
| `GET` | `/api/v1/health` | Runtime health check (no secrets exposed) |
| `GET`, `POST` | `/api/v1/workspaces` | List or create workspaces |
| `GET`, `PATCH`, `DELETE` | `/api/v1/workspaces/[workspaceId]` | Fetch, update/save draft (`expectedVersion`), or delete a workspace |
| `POST` | `/api/v1/workspaces/[workspaceId]/imports` | Upload and validate JSON/CSV dataset imports |
| `GET`, `POST` | `/api/v1/workspaces/[workspaceId]/extractions` | List or run bounded document extractions |
| `GET`, `PATCH` | `/api/v1/workspaces/[workspaceId]/extractions/[recordId]` | Inspect or update an extraction record |
| `GET`, `POST` | `/api/v1/workspaces/[workspaceId]/provenance` | Review/apply import provenance and correction history |
| `POST` | `/api/v1/workspaces/[workspaceId]/constraints/interpret` | Interpret natural-language rules into pending proposals |
| `POST` | `/api/v1/workspaces/[workspaceId]/constraints/confirm` | Explicitly confirm or reject proposed constraint rules |
| `POST` | `/api/v1/workspaces/[workspaceId]/validate` | Run deterministic cross-workflow validation |
| `POST` | `/api/v1/workspaces/[workspaceId]/generate` | Run bounded deterministic schedule/seating/pod generation |
| `GET`, `POST` | `/api/v1/workspaces/[workspaceId]/exports` | Generate deterministic `csv`, `ics`, or `print` export artifacts (`download=true` streams file) |

---

## 5. Database & Persistence Notes

- **Local Demo Mode:** Uses `LocalDemoPersistenceAdapter` (in-memory or isolated JSON snapshot file) so the entire application runs without a database server.
- **Production Persistence:** Relational PostgreSQL/Supabase schema migrations define strict ownership foreign keys, lifecycle constraints, and query indexes (`tests/relational-schema.test.ts`, `tests/database-indexes-constraints.test.ts`).
- **Backup & Recovery:** See `docs/05-operations/BACKUP_AND_RECOVERY.md` for local snapshot and Postgres backup/restore procedures.

---

## 6. Troubleshooting

- **Port `3000` already in use (`EADDRINUSE`):** Start the production preview on an alternate port: `npm --prefix frontend run start -- -p 3005`.
- **Intermittent `500` in `tests/backend-integration.test.ts` on Windows:** Rapid temp-file atomic renames inside `persistence.local.ts` can hit Windows file-lock contention during parallel/rapid calls (`EPERM`). Re-running the test or running on Linux CI resolves the flake.
- **Export Preview shows "Unsaved canvas edits detected":** Server CSV/ICS/Print exports always reflect the last saved version (`vN`). Save a draft first or use **Print Page** for the current in-memory view.
- **Session Activity resets after reload:** In-memory manual edit history resets on full browser reload; persisted `Saved Version History` (`v1..vN`) remains intact on the server.

---

## 7. Known Limitations & Related Handover Docs

- Deterministic constraint-aware heuristics are used (no claim of global mathematical optimality on very large institutional datasets).
- AI rule interpretation is optional and gated by human confirmation (`Confirm` / `Reject`).
- Automated responsive QA ran in Chromium (`27/27` route × viewport checks passed); manual Safari/WebKit and Firefox spot-checks remain for release review (`CP-87`).

**Handover References:**
- `docs/03-architecture/AUTHENTICATION_DECISION.md`
- `docs/03-architecture/CSV_IMPORT_MAPPING.md`
- `docs/04-quality/CP-84_RESPONSIVE_QA_REPORT.md`
- `docs/05-operations/BACKUP_AND_RECOVERY.md`
- `docs/05-operations/DEPLOYMENT_RUNBOOK.md`
- `docs/05-operations/PRIVACY_AND_DATA_RETENTION.md`
- `docs/06-execution/CP-88_DEMO_SCRIPT_AND_ASSETS.md`
