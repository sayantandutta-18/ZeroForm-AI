# Backup and Recovery Strategy (CP-79)

**Phase:** PHASE 08 — SECURITY, PRIVACY & RELIABILITY  
**Applies to:** Local Demo Snapshot Store (`PERSISTENCE_PROVIDER=local`) and PostgreSQL / Supabase (`PERSISTENCE_PROVIDER=supabase`)

---

## 1. Local Demo Mode (`PERSISTENCE_PROVIDER=local`)

### Backup / Snapshot
- Local demo workspaces, version snapshots, and audit events are persisted atomically to a JSON snapshot file managed by [`LocalDemoPersistenceAdapter`](../../frontend/src/server/adapters/persistence.local.ts).
- **Backup command:** Copy the snapshot file to a timestamped backup outside the repository:
  ```bash
  cp /path/to/zeroform-demo-store.json /backups/zeroform-demo-$(date -u +%Y%m%dT%H%M%SZ).json
  ```

### Restore & Reseed Rehearsal
1. Stop the local server if running.
2. Replace the active snapshot file with a verified backup JSON file (validating JSON syntax before starting).
3. If the snapshot is corrupted or intentionally reset, delete the snapshot file and reseed synthetic demo workspaces across all four workflows (`course-planner`, `exam-seating`, `student-arrangement`, `teacher-schedule`) via `WorkspaceService.createWorkspace({ ..., loadDemoSeed: true })` (backed by `frontend/src/server/seeds/demo-datasets.ts`).

---

## 2. Production PostgreSQL / Supabase (`PERSISTENCE_PROVIDER=supabase`)

### Backup Strategy
- **Automated Daily Snapshots + WAL / PITR:** Enable Supabase Point-in-Time Recovery (PITR) for production projects (target **RPO <= 15 minutes**, **RTO <= 1 hour**).
- **Logical Export (`pg_dump`):** Run scheduled encrypted logical backups of schema + data:
  ```bash
  pg_dump --format=custom --no-owner --no-privileges "$DATABASE_URL" -f "zeroform_$(date -u +%Y%m%dT%H%M%SZ).dump"
  ```
- **Schema Migrations:** All DDL (`database/migrations/0001_initial_schema.sql`, `0002_indexes_and_constraints.sql`, `0003_rls_and_access_policies.sql`) is version-controlled in Git.

### Restore Procedure (Non-Production Rehearsal First)
1. Provision a clean target database and apply `database/migrations/*.sql` in order, or restore directly from the `.dump` archive:
   ```bash
   pg_restore --clean --if-exists --no-owner --no-privileges -d "$TARGET_DATABASE_URL" zeroform_backup.dump
   ```
2. Verify Row-Level Security (RLS) is enabled and forced on all tenant tables (`workspaces`, `workspace_versions`, `audit_events`).
3. Run `npm run test` against the restored non-production instance before switching traffic.

---

## 3. Security & Privacy Rules for Backups
- Never commit database dumps or `.json` store snapshots to Git.
- Never include `SESSION_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, or `GEMINI_API_KEY` inside backup archives.
- Encrypt off-site backups at rest and restrict access to authorized operators.
