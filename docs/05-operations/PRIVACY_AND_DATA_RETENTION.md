# Privacy, Data Handling & Retention Policy (CP-76)

**Phase:** PHASE 08 — SECURITY, PRIVACY & RELIABILITY  
**Applies to:** ZeroForm AI API (`PERSISTENCE_PROVIDER=local` and `PERSISTENCE_PROVIDER=supabase`) and all 4 workflows (`course-planner`, `exam-seating`, `student-arrangement`, `teacher-schedule`).

---

## 1. Data Collected & Stored

| Data Category | Examples | Storage Scope |
|---|---|---|
| Workspace & Versions | Title, workflow kind, draft/published state, immutable `workspace_versions` | Stored in active persistence store (`workspaces`, `workspace_versions`) |
| Workflow Datasets | Courses, rooms, time slots, candidate numbers, student pods, faculty assignments | Stored inside versioned `inputDataset` snapshots (database or local JSON store) |
| Import Provenance | Sanitized upload basename, SHA-256 checksum, `import_batches`, row-level `extraction_records`, correction history | Stored in `import_batches` and `extraction_records` tied to `workspaceId` |
| Constraints & Schedules | Interpreted rule text, confirmation status, solver allocations, `validation_report` | Stored in `workspace_versions` and `schedule_runs` |
| Audit Events | Actor ID, action (`workspace.created`, `import.uploaded`, `workspace.deleted`, etc.), request ID, timestamp | Append-only `audit_events` (non-sensitive operational metadata only; zero raw secrets) |

---

## 2. Synthetic Data in Demo Mode (`NEXT_PUBLIC_DEMO_MODE="true"`)

- Seeded templates (`frontend/src/server/seeds/demo-datasets.ts`) and unauthenticated demo workspaces (`isDemo: true`, scoped to `DEMO_INSTITUTION_ID` and `DEMO_ACTOR_ID`) use **synthetic placeholder records only** (fake course codes, synthetic candidate IDs, `@zeroform.example` / synthetic domains).
- Never upload real personal contact numbers, government IDs, or private institutional records when running unauthenticated demo mode.
- Unauthenticated demo callers are blocked (`401`) from reading, modifying, or listing private (`isDemo: false`) workspaces and non-demo audit events.

---

## 3. Data Sent to External AI Providers

- **Default (`AI_PROVIDER="none"`):** Zero workspace, document, or instruction data leaves the application server. All four workflows remain operational via CSV upload, sample seeds, manual entry, and deterministic rule/schedule engines.
- **When enabled (`AI_PROVIDER="gemini"`):**
  - Only the specific untrusted rule instruction (for constraint interpretation) or uploaded PDF/image binary + workflow kind + sanitized filename basename (`sanitizeFileNameForPrompt`) is sent to the configured server-side Gemini endpoint.
  - `minimizeAndRedactForProvider()` redacts emails, URLs, and long numeric identifiers/phones before prompt construction, and isolates user text inside `<UNTRUSTED_DATA>` delimiters.
  - Internal `workspaceId`, workspace titles, database credentials, and API keys are never embedded in AI prompts.
  - AI outputs are validated strictly by Zod + domain rules and never auto-confirm rules or publish schedules without human confirmation.

---

## 4. Export Behavior

- Exports (`POST` and `GET /api/v1/workspaces/[workspaceId]/exports`) are generated deterministically on demand in `csv`, `print` (HTML), or `ics` format.
- Responses include `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: no-referrer`.
- CSV cells neutralize formula-trigger prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`); print HTML escapes all fields and enforces a strict Content-Security-Policy (`default-src 'none'; style-src 'unsafe-inline'`).

---

## 5. Deletion & Retention Behavior Across Persistence Layers

- **Eligible deletions (`DELETE /api/v1/workspaces/[workspaceId]`):** Draft and unpublished workspaces can be permanently deleted only by authorized workspace owners/admins (`403` for `auditor`/`viewer`/non-owners; `404` across institutions).
- **Published immutability:** Workspaces with `status = "PUBLISHED"` or a recorded `publishedVersion` reject deletion (`409` / `PublishedImmutableError`) so published institutional academic schedules remain auditable; use archiving rather than hard deletion when retiring published records.
- **Cascade & Audit Parity:**
  - **PostgreSQL / Supabase (`database/migrations/0001_initial_schema.sql`):** Deleting a workspace hard-deletes child `workspace_versions`, `import_batches`, `extraction_records`, `input_datasets`, `constraint_rules`, `schedule_runs`, `validation_reports`, and `publish_approvals` (`ON DELETE CASCADE`). Historical `audit_events.workspace_id` rows transition to `NULL` (`ON DELETE SET NULL`) to preserve operational accountability without dangling workspace references.
  - **Local Demo Persistence (`LocalDemoPersistenceAdapter`):** Deleting a workspace removes the workspace, all child `versions`, `importBatches`, and `extractionRecords`, detaches prior `auditEvents` (`workspaceId = null`), records a non-PII `workspace.deleted` audit event, and atomically flushes the snapshot to disk.
- **Machine-Readable Disclosure:** `GET /api/v1/health` exposes the active `dataHandling` policy state (`syntheticDemoOnly`, `aiDataMinimization`, `exportsCached`, `deletionBehavior`) matching runtime configuration.
