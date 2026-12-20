# ZeroForm AI Deployment Runbook (CP-86)

**Phase:** PHASE 09 — TESTING, RELEASE & OPERATIONS  
**Architecture Baseline:** Next.js App Router + Route Handlers (`frontend/`) + PostgreSQL / Supabase (`database/migrations/`), per [`ARCHITECTURE_DECISION_RECORD.md`](../03-architecture/ARCHITECTURE_DECISION_RECORD.md).

> **Strict Rule:** This configuration prepares reproducible builds and deployment workflows only. Never deploy to staging or production without explicit human approval after verifying CI gates and staging rehearsals.

---

## 1. Host Options & Build Settings

### Option A — Vercel (Recommended Managed Host)
- **Root Directory:** `frontend` (configured via [`frontend/vercel.json`](../../frontend/vercel.json))
- **Node.js Runtime:** `24.13.0` LTS (`>=24.0.0`, pinned in `.nvmrc` and `frontend/package.json`)
- **Install Command:** `npm ci`
- **Build Command:** `npm run check` (runs `prettier`, `eslint`, `tsc --noEmit`, `node --test`, and `next build`)
- **Tracing Root:** Configured in [`frontend/next.config.ts`](../../frontend/next.config.ts) (`outputFileTracingRoot`) to keep serverless bundles scoped cleanly inside `frontend/`.

### Option B — Container / Node Host (`frontend/Dockerfile`)
```bash
cd frontend
docker build -t zeroform-ai:release .
docker run --rm -p 3000:3000 --env-file .env.local zeroform-ai:release
```
Includes non-root runtime user (`nextjs`) and built-in container `HEALTHCHECK` probing `GET /api/v1/health`.

---

## 2. Environment Variable Injection

Inject environment secrets strictly through the host's secret manager (never commit `.env` or `.env*.local` files). Reference templates:
- Local / Demo: [`frontend/.env.example`](../../frontend/.env.example)
- Production: [`frontend/.env.production.example`](../../frontend/.env.production.example)

Required production toggles:
- `NODE_ENV="production"`
- `NEXT_PUBLIC_DEMO_MODE="false"` (enforces fail-closed auth; disables demo bypass)
- `PERSISTENCE_PROVIDER="supabase"`
- `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
- `SESSION_SECRET` (minimum 32 characters)
- `AI_PROVIDER="none"` (or `"gemini"` + `GEMINI_API_KEY` when AI extraction/interpretation is approved)

---

## 3. Database Migrations (Run Before Switching Production Traffic)

Apply SQL migrations in exact order against the target PostgreSQL / Supabase database:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/0001_initial_schema.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/0002_indexes_and_constraints.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/0003_rls_and_access_policies.sql
```

Before promoting production traffic, verify Row-Level Security (`FORCE ROW LEVEL SECURITY`) is active on tenant tables (`workspaces`, `workspace_versions`, `audit_events`, etc.) and run backup rehearsal checks per [`BACKUP_AND_RECOVERY.md`](./BACKUP_AND_RECOVERY.md).

---

## 4. Health Check, TLS & Release Gate

1. **Preflight gate (local or CI):**
   ```bash
   cd frontend
   npm ci
   npm run check
   npm run deploy:preflight
   ```
2. **Health Probe Endpoint:** `GET /api/v1/health`
   - Expected status: `200 OK`
   - Expected JSON body keys: `data.status === "ok"`, `data.persistence`, `data.ai`, `data.environment`, `data.dataHandling`.
   - Zero credentials or API keys appear in health responses.
3. **Edge TLS / Security Headers:** Enforce HTTPS + `Strict-Transport-Security` at the host CDN/load balancer edge; application-level security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, CSP, `poweredByHeader: false`) are configured in `frontend/next.config.ts` and `src/server/http/api-response.ts`.
4. **Rollback:** Keep the previous immutable build image or Vercel deployment active; roll back application release immediately if `/api/v1/health` fails or 5xx rate spikes, keeping schema migrations backward-compatible (`expand-migrate-contract`).
