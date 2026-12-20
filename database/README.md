# ZeroForm AI Database Migrations

PostgreSQL / Supabase SQL migrations for ZeroForm AI.

- `0001_initial_schema.sql` (`CP-25`): Core tables for tenancy, workspaces, immutable versions, imports/provenance, datasets, typed constraints, generated schedules, validation reports, approvals, and audit events using `JSONB` for versioned workflow payloads.
- `0002_indexes_and_constraints.sql` (`CP-26`): Performance indexes, ownership composite FKs, and domain check constraints.
- `0003_rls_and_access_policies.sql` (`CP-27`): Row-Level Security (`ENABLE` + `FORCE`) policies for authenticated multi-tenant mode, plus immutable `audit_events`.

## Running on a Clean PostgreSQL / Supabase Database

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/0001_initial_schema.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/0002_indexes_and_constraints.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/0003_rls_and_access_policies.sql
```

## Local Demo Security Notice (`CP-27`)

In local demo mode (`PERSISTENCE_PROVIDER=local`), the application uses `LocalDemoPersistenceAdapter` with synthetic demo data. **The local demo store is not multi-user secure** and must not be used to store real institutional or private student records. Multi-user isolation requires authenticated sessions (`CP-72`/`CP-73`) and PostgreSQL RLS (`0003_rls_and_access_policies.sql`).
