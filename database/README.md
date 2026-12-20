# ZeroForm AI Database Migrations

PostgreSQL / Supabase SQL migrations for ZeroForm AI.

- `0001_initial_schema.sql` (`CP-25`): Core tables for tenancy, workspaces, immutable versions, imports/provenance, datasets, typed constraints, generated schedules, validation reports, approvals, and audit events using `JSONB` for versioned workflow payloads.
- `0002_indexes_and_constraints.sql` (`CP-26`): Performance indexes and domain check constraints (next checkpoint).
- `0003_rls_and_access_policies.sql` (`CP-27`): Row-level security policies for authenticated multi-tenant mode (subsequent checkpoint).

## Running on a Clean PostgreSQL / Supabase Database

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/0001_initial_schema.sql
```

In local demo mode (`PERSISTENCE_PROVIDER=local`), the application runs via `LocalDemoPersistenceAdapter` without requiring a live PostgreSQL server.
