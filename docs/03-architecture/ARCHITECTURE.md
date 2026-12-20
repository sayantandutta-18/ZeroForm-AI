# System Architecture

## Logical architecture
```mermaid
flowchart TD
  U[User: Admin / Faculty / Exam Cell] --> W[Next.js Web App]
  W -->|HTTPS REST| API[NestJS Modular API]
  W -->|Signed upload| OBJ[Private Object Storage]
  API --> AUTH[Auth + Tenant Access]
  API --> DB[(PostgreSQL)]
  API --> Q[Job Queue / Redis]
  Q --> WORKER[Import / AI / Export / Solver Workers]
  WORKER --> GEM[Gemini API]
  WORKER --> OBJ
  WORKER --> DB
  API --> SOLVER[Deterministic Solver Package]
  SOLVER --> DB
  API --> OBS[Logs / Metrics / Traces]
```

## API modules
- IdentityModule: accounts, sessions, invitations, MFA extension point.
- InstitutionsModule: tenant settings, departments, academic terms.
- MembershipsModule: role assignments and permissions.
- ImportsModule: upload lifecycle, parsing jobs, field mapping and review.
- AIInterpretationModule: extraction and constraint parsing adapters.
- CoursesModule: catalogues, course offerings and credits.
- TeamsModule: roster and team arrangements.
- ExamsModule: exam sessions, rooms, seats and candidate allocations.
- TimetablesModule: faculty, availability, slots and teaching assignments.
- ConstraintsModule: typed constraint definitions and policy versions.
- SolverModule: deterministic validation and optimization orchestration.
- PlansModule: draft/version/approval/publish/export.
- AuditModule: append-only audit events.
- NotificationsModule: email/in-app notices if enabled.

## Data flow
1. Browser requests a scoped upload authorization.
2. Browser uploads to private object storage using a short-lived signed URL.
3. API records the upload and queues extraction.
4. Worker scans file type/size, parses data and calls Gemini only for supported AI tasks.
5. Output is validated against Zod/JSON Schema and normalized.
6. User reviews and corrects extracted data.
7. Confirmed records + typed constraints enter solver.
8. Solver returns assignments, hard-constraint results and soft objective score.
9. API persists a versioned draft and validation report in a transaction.
10. User reviews canvas, makes edits and revalidates.
11. Authorized approver publishes a validated version; export references that exact version.

## Reliability boundaries
- AI provider outage: allow manual correction/import and typed constraints; do not fabricate extraction.
- Speech unsupported: show typed command input.
- Queue outage: preserve upload state and allow safe retry; do not claim processing completed.
- Solver timeout: return job status and retain inputs; do not silently publish partial output.
- Database outage: fail writes safely and show retry state.
- Object storage outage: block upload and keep existing records accessible if possible.

## Tenant isolation
Every tenant-owned row contains `institution_id` directly or through a verified parent relationship. Every API query must scope by the authenticated membership. Add database constraints and integration tests to prevent cross-tenant reads/writes. Consider PostgreSQL row-level security as defense in depth after connection-pooling behavior is tested.
