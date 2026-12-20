# CP-21 — Domain Model and Entity Glossary

**Status:** Complete  
**Checkpoint:** `CP-21` (`PHASE 03 — DATABASE & DATA CONTRACTS`)  
**Aligned Sources:** `docs/03-architecture/ARCHITECTURE_DECISION_RECORD.md` (`CP-03`), `docs/03-architecture/DATABASE.md`, `docs/01-product/USER_JOURNEYS.md`, `docs/02_AUTHORIZATION_RBAC_TENANT_ISOLATION.md`, `frontend/src/types/index.ts`

---

## 1. Purpose & Contract Scope

This document defines the canonical domain entities, naming rules, ownership boundaries, lifecycle transitions, and deletion rules for **ZeroForm AI** before TypeScript domain types (`CP-22`), Zod schemas (`CP-23`), and persistence adapters (`CP-24`–`CP-30`) are implemented.

All four product workflows share one unified workspace, versioning, validation, and audit envelope while keeping workflow-specific datasets, constraints, and assignments strongly typed.

---

## 2. Naming & Representation Conventions

- **TypeScript / JSON API contracts:** `camelCase` field names, UTC ISO-8601 timestamps (`YYYY-MM-DDTHH:mm:ss.sssZ`), and UUID v4 identifiers.
- **PostgreSQL relational schema (`CP-25`):** `snake_case` table and column names, `TIMESTAMPTZ` in UTC, `UUID` primary keys, and `JSONB` for bounded versioned snapshots and constraint parameter bags.
- **Enumerations:** Shared string literal unions defined once in `frontend/src/types/` (`CP-22`) and mirrored in `frontend/src/schemas/` (`CP-23`).

---

## 3. Canonical Entity Glossary

### 3.1 Identity & Tenancy (Active When Auth Enabled; Synthetic Demo Context Otherwise)

| Entity | Key Attributes | Description & Rules |
|---|---|---|
| **Institution** | `id`, `name`, `slug`, `timezone`, `isDemo`, `createdAt` | Tenant root. In hackathon demo mode, a single synthetic demo institution (`isDemo: true`) isolates demo workspaces. |
| **User** | `id`, `email`, `displayName`, `status`, `createdAt` | Authenticated principal (or synthetic demo operator when `NEXT_PUBLIC_DEMO_MODE=true`). Never store real student PII in demo seeds. |
| **Membership** | `id`, `institutionId`, `userId`, `role`, `status`, `createdAt` | Binds a `User` to an `Institution` with an RBAC role (`owner`, `admin`, `scheduler`, `reviewer`, `viewer`, `auditor`, `demo_user`). Unique on `(institutionId, userId)`. |

### 3.2 Workspace & Versioning Envelope

| Entity | Key Attributes | Description & Rules |
|---|---|---|
| **Workspace** | `id`, `institutionId`, `ownerUserId`, `workflowKind`, `title`, `description`, `status`, `currentVersion`, `publishedVersion`, `isDemo`, `createdAt`, `updatedAt`, `archivedAt` | Root container for one planning engagement (`WorkflowProject` in `DATABASE.md`). `workflowKind` is one of the 4 `WorkflowKind` values. Tracks optimistic lock `currentVersion`. |
| **WorkspaceVersion** | `id`, `workspaceId`, `versionNumber`, `lifecycleState`, `datasetSnapshot`, `constraintsSnapshot`, `scheduleId`, `validationReportId`, `changeSummary`, `createdBy`, `createdAt` | Immutable snapshot of workspace inputs, confirmed constraints, and optional generated result at `versionNumber`. Unique on `(workspaceId, versionNumber)`. |

### 3.3 Workflow Types (`WorkflowKind`)

Canonical values locked in `frontend/src/types/index.ts` and `frontend/src/features/index.ts`:

| `WorkflowKind` | Route Path | Input Domain Entities | Output Allocation Unit |
|---|---|---|---|
| `course-planner` | `/workspace/course-planner` | `Course`, `TimeSlot`, `Room`, `CourseOffering`, credit bounds | Conflict-free course-to-slot-and-room placement |
| `student-arrangement` | `/workspace/student-arrangement` | `StudentRosterEntry`, verified `skills`, team min/max size policy | Balanced student-to-team pod assignment |
| `exam-seating` | `/workspace/exam-seating` | `ExamSession`, `Candidate`, `ExamRoom`, `Seat` (including `isBlocked`) | Candidate-to-unblocked-seat allocation |
| `teacher-schedule` | `/workspace/teacher-schedule` | `FacultyMember`, `AvailabilityWindow`, `Room`, max consecutive hours & workload policy | Faculty lecture-to-slot-and-room assignment |

### 3.4 Input Datasets, Imports & Provenance

| Entity | Key Attributes | Description & Rules |
|---|---|---|
| **ImportBatch** | `id`, `workspaceId`, `sourceKind` (`csv \| manual \| seed \| pdf \| image`), `fileName`, `mimeType`, `byteSize`, `checksumSha256`, `status`, `rowCount`, `errorCount`, `createdBy`, `createdAt` | Tracks every uploaded CSV/document or loaded synthetic seed batch. Enforces size, MIME, and row bounds before parsing. |
| **InputDataset** | `id`, `workspaceId`, `versionNumber`, `workflowKind`, `records`, `normalizationWarnings`, `updatedAt` | Normalized, typed input records ready for deterministic validation and solving. |
| **ExtractionRecord** | `id`, `importBatchId`, `workspaceId`, `sourceRef` (row/page/column), `rawPayload`, `normalizedPayload`, `confidence`, `reviewStatus` (`pending \| confirmed \| corrected \| rejected`), `correctedBy`, `correctedAt` | Preserves raw source provenance alongside normalized values and user corrections (`CP-50`). Low-confidence or AI-extracted records require review before solving. |

### 3.5 Constraints & AI Rule Interpretation

| Entity | Key Attributes | Description & Rules |
|---|---|---|
| **ConstraintRule** | `id`, `workspaceId`, `workflowKind`, `code`, `category`, `severity` (`hard \| soft`), `parameters`, `sourceType` (`manual \| ai_interpreted \| template`), `sourceText`, `confidence`, `confirmationStatus` (`pending_confirmation \| confirmed \| rejected`), `confirmedBy`, `confirmedAt`, `isEnabled` | Typed rule enforced by the deterministic engine. AI-interpreted rules start as `pending_confirmation` and **never** take effect until explicitly confirmed (`CP-35`, `CP-46`). |

### 3.6 Generated Schedules & Assignments

| Entity | Key Attributes | Description & Rules |
|---|---|---|
| **GeneratedSchedule** | `id`, `workspaceId`, `versionNumber`, `solverVersion`, `status` (`completed \| infeasible \| timed_out \| failed`), `assignments`, `unplacedItems`, `softScore`, `hardConstraintsPassed`, `explanations`, `durationMs`, `generatedBy`, `generatedAt` | Deterministic solver output bound to a specific `WorkspaceVersion`. Includes human-readable explanations and bounded execution metadata. |
| **AllocationAssignment** | `id`, `workspaceId`, `versionNumber`, `entityType`, `entityId`, `resourceId`, `slotId`, `position`, `isLocked`, `metadata` | Individual placement card (course placement, team assignment, exam seat, or faculty lecture). `isLocked: true` cards remain pinned during re-generation unless unlocked. |

### 3.7 Validation Reports, Approvals & Audit Events

| Entity | Key Attributes | Description & Rules |
|---|---|---|
| **ValidationReport** | `id`, `workspaceId`, `versionNumber`, `validatorVersion`, `isValid`, `hardViolationCount`, `softWarningCount`, `findings`, `validatedAt` | Deterministic rule-engine evidence required before approval/publish. Must match exact `versionNumber`. |
| **ValidationFinding** | `id`, `ruleCode`, `severity` (`error \| warning \| info`), `entityRefs`, `message`, `explanation`, `suggestedAction` | Actionable conflict or advisory finding linked to specific entity IDs. |
| **ApprovalRecord** | `id`, `workspaceId`, `versionNumber`, `decision` (`approved \| rejected`), `reason`, `decidedBy`, `decidedAt` | Explicit human sign-off required to transition `PENDING_APPROVAL` → `PUBLISHED`. |
| **AuditEvent** | `id`, `institutionId`, `workspaceId`, `actorId`, `action`, `resourceType`, `resourceId`, `metadata`, `requestId`, `createdAt` | Append-only audit log for workspace mutations, imports, constraint confirmations, generation runs, manual moves, approvals, exports, and deletions. |

---

## 4. Entity Relationship Diagram

```mermaid
erDiagram
  INSTITUTION ||--o{ MEMBERSHIP : grants
  USER ||--o{ MEMBERSHIP : holds
  INSTITUTION ||--o{ WORKSPACE : owns
  WORKSPACE ||--o{ WORKSPACE_VERSION : snapshots
  WORKSPACE ||--o{ IMPORT_BATCH : receives
  IMPORT_BATCH ||--o{ EXTRACTION_RECORD : produces
  WORKSPACE ||--o{ INPUT_DATASET : normalizes
  WORKSPACE ||--o{ CONSTRAINT_RULE : configures
  WORKSPACE_VERSION ||--o| GENERATED_SCHEDULE : outputs
  GENERATED_SCHEDULE ||--o{ ALLOCATION_ASSIGNMENT : contains
  WORKSPACE_VERSION ||--o| VALIDATION_REPORT : verifies
  VALIDATION_REPORT ||--o{ VALIDATION_FINDING : details
  WORKSPACE_VERSION ||--o{ APPROVAL_RECORD : reviewed_by
  INSTITUTION ||--o{ AUDIT_EVENT : logs
  WORKSPACE ||--o{ AUDIT_EVENT : scopes
```

---

## 5. Ownership, Lifecycle & Deletion Behavior

### 5.1 Ownership & Tenant Isolation
- Every `Workspace` is scoped by `(institutionId, ownerUserId)`.
- Child entities (`WorkspaceVersion`, `ImportBatch`, `InputDataset`, `ExtractionRecord`, `ConstraintRule`, `GeneratedSchedule`, `AllocationAssignment`, `ValidationReport`, `ApprovalRecord`) inherit ownership from their parent `Workspace` and carry `workspaceId` (plus `institutionId` where queried at tenant scope).
- **Local demo boundary (`CP-27`):** When running with the local/demo adapter and `NEXT_PUBLIC_DEMO_MODE=true`, workspaces live under a single synthetic demo institution; the local demo store is **not** multi-user isolated. Multi-user isolation requires verified auth + tenant membership checks (`CP-72`, `CP-73`) and database RLS (`CP-27`).

### 5.2 Lifecycle State Machine (`PlanLifecycleState`)

Canonical states locked in `frontend/src/types/index.ts` and `docs/01-product/USER_JOURNEYS.md`:

- **Primary progression:**  
  `DRAFT` → `IMPORTING` → `NEEDS_REVIEW` → `READY_TO_SOLVE` → `SOLVING` → `GENERATED` → `EDITING` → `VALIDATED` → `PENDING_APPROVAL` → `PUBLISHED` → `ARCHIVED`
- **Failure & retry paths:**  
  - `IMPORT_FAILED` (from `IMPORTING`; preserves uploaded metadata and allows retry to `IMPORTING` or `DRAFT`)
  - `SOLVER_FAILED` (from `SOLVING`; preserves inputs/constraints and allows retry to `READY_TO_SOLVE` / `SOLVING`)
  - `VALIDATION_FAILED` (from `GENERATED` / `EDITING` / `READY_TO_SOLVE`; returns actionable `ValidationFinding` items and allows editing back to `EDITING` / `READY_TO_SOLVE`)
- **Concurrency & immutability invariants:**
  - Every mutating command (`PATCH` workspace, manual move, validate, approve, publish) checks `expectedVersion` and fails with `409 VERSION_CONFLICT` on stale writes.
  - `PUBLISHED` versions are immutable; editing a published workspace creates a new draft `WorkspaceVersion` (`versionNumber + 1`) in `DRAFT` or `EDITING` without mutating the published snapshot.
  - AI extraction and constraint interpretation never skip `NEEDS_REVIEW` / `pending_confirmation` or auto-publish.

### 5.3 Deletion & Retention Behavior
- **Published workspaces:** Cannot be hard-deleted through standard user APIs; they transition to `ARCHIVED` so `WorkspaceVersion`, `ValidationReport`, `ApprovalRecord`, and `AuditEvent` history remain intact.
- **Unpublished draft workspaces (`DRAFT`, `IMPORT_FAILED`, `NEEDS_REVIEW`, `READY_TO_SOLVE`, `EDITING`):** Owner (or authorized admin) may soft-archive or hard-delete. Hard deletion atomically removes dependent `WorkspaceVersion`, `ImportBatch`, `ExtractionRecord`, `InputDataset`, `ConstraintRule`, `GeneratedSchedule`, `AllocationAssignment`, and `ValidationReport` records.
- **Audit trail:** `AuditEvent` records are append-only; deleting a draft workspace appends a final deletion `AuditEvent` referencing `workspaceId` without storing deleted PII payloads.
