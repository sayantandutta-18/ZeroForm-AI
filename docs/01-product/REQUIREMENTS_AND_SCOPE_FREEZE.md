# CP-01 — Requirements and Scope Freeze

**Status:** Complete (Draft Frozen for Hackathon MVP & Phased Production)  
**Checkpoint:** CP-01 (`PHASE 00 — PROJECT AUDIT & CONTROL`)  
**Sources:** `docs/01-product/PRD.md`, `docs/01-product/USER_JOURNEYS.md`, `docs/ASSUMPTIONS_AND_OPEN_QUESTIONS.md`, `docs/README.md`

---

## 1. User Roles (Institution-Scoped)

| Role | Scope & Core Responsibilities | Hackathon MVP | Production |
|---|---|---|---|
| **Institution Owner** | Configure institution, invite admins, view audit & usage | Demo/Single-tenant | Full RBAC |
| **Institution Admin** | Manage terms, departments, rooms, courses, faculty, users | Demo workspace admin | Full RBAC |
| **Academic Coordinator** | Configure course catalogues, credits, timetable constraints | Included (`WF-01`, `WF-04`) | Full RBAC |
| **Exam Cell Operator** | Import candidates, configure rooms/seats, generate & publish seating | Included (`WF-03`) | Full RBAC |
| **Faculty** | Submit availability/workload, review assigned schedules | Included (`WF-04` data) | Full RBAC |
| **Reviewer / Approver** | Review draft plans and approve publication | Simulated/Local toggle | Full RBAC |
| **Student** | Read-only view of published schedule, team, or seat | Post-MVP / Read-only view | Full RBAC |

---

## 2. Four Core Workflow Journeys

All four workflows share the lifecycle states defined in `USER_JOURNEYS.md`:
`DRAFT → IMPORTING → NEEDS_REVIEW → READY_TO_SOLVE → SOLVING → GENERATED → EDITING → VALIDATED → PENDING_APPROVAL → PUBLISHED → ARCHIVED`  
Failure states (`IMPORT_FAILED`, `SOLVER_FAILED`, `VALIDATION_FAILED`) preserve inputs and provide a retry path.

1. **WF-01 — CBCS Course Planner:** Upload/scan course catalogue → review/confirm extracted courses & credits → speak/type constraints → confirm typed constraints → deterministic timetable generation → drag/keyboard adjust & lock → revalidate → export PDF/ICS.
2. **WF-02 — Student Arrangement (Projects & Jobs):** Upload roster CSV → normalize & review duplicates/invalid rows → configure team size, skill coverage, and approved non-sensitive diversity rules → generate balanced teams with unmet-constraint explanations → drag/move students between pods → revalidate → export team lists.
3. **WF-03 — Exam Seating Arrangement:** Import candidate list & room/bench layout → confirm capacities, unusable seats, and separation/alternation rules → allocate unique seats deterministically → block/unblock seats or drag candidates → revalidate capacity/duplicates/conflicts → export PDF.
4. **WF-04 — Teacher Class Schedule:** Import faculty workload & teaching requirements → review availability & max consecutive classes → add availability/workload constraints → generate draft timetable → drag lecture blocks with live conflict feedback → revalidate & export PDF/ICS.

---

## 3. Traceable Requirements Matrix (FR-001 to FR-016)

| ID | Requirement | Priority | MVP / Prod | Mapped Checkpoints | Acceptance Criteria |
|---|---|---|---|---|---|
| **FR-001** | Institution-scoped accounts, roles & invitations | P0 | Prod (Demo workspace in MVP) | CP-27, CP-72, CP-73 | API enforces tenant scoping and role checks; no client-only authz. |
| **FR-002** | Create & manage academic terms and workflow projects | P0 | MVP | CP-14, CP-15, CP-28, CP-33 | Users can create, list, open, and persist workflow workspaces. |
| **FR-003** | Upload PDF, CSV and image inputs with validation | P0 | MVP (CSV + sample) | CP-34, CP-41, CP-42, CP-74 | File type/size validated; actionable errors; failed imports preserve state. |
| **FR-004** | Extract structured records using AI with schema validation | P0 | Conditional MVP | CP-36, CP-44, CP-45, CP-48 | AI output validated against Zod schemas; graceful fallback on outage. |
| **FR-005** | Review/correct extracted records before solver use | P0 | MVP | CP-43, CP-50 | Users can edit/confirm extracted rows before `READY_TO_SOLVE`. |
| **FR-006** | Accept typed constraints & browser speech input | P0 | MVP (Typed + Web Speech) | CP-46, CP-47 | Typed input always works; Web Speech degrades gracefully when unsupported. |
| **FR-007** | Convert natural language into typed constraint proposals | P0 | MVP (Rule parser + AI) | CP-35, CP-46, CP-51 | High-impact/ambiguous constraints require explicit user confirmation. |
| **FR-008** | Deterministic validation & conflict explanations | P0 | MVP | CP-37, CP-51–CP-63, CP-80 | Solver/validator reports exact hard-constraint pass/fail and soft score. |
| **FR-009** | Drag, move, lock & undo canvas placements | P0 | MVP | CP-64, CP-69, CP-70 | Dragging/keyboard move updates draft, triggers revalidation, supports lock/undo. |
| **FR-010** | Persist drafts, versions & validation reports | P0 | MVP (Local adapter) | CP-24–CP-30 | Autosave status visible; no silent data loss; published plans immutable. |
| **FR-011** | PDF export for all four workflows | P0 | MVP | CP-39, CP-71 | Exported PDF matches selected validated plan version. |
| **FR-012** | ICS export for timetable workflows | P1 | MVP / Stretch | CP-39, CP-71 | Valid RFC 5545 `.ics` generated for `WF-01` and `WF-04`. |
| **FR-013** | Approval & publication workflow | P1 | Prod (Simulated in MVP) | CP-30, CP-73 | Only authorized approver can publish; edits create a new draft version. |
| **FR-014** | Audit history for critical actions | P0 | Prod (Local log in MVP) | CP-77 | Append-only audit events for imports, overrides, approvals, exports. |
| **FR-015** | Offline demo / read-only fallback | P1 | MVP | CP-24, CP-29, CP-48 | Demo works locally with synthetic seed datasets without external keys. |
| **FR-016** | Analytics & institution-level usage reports | P2 | Post-MVP | CP-88+ | Deferred until core 4 workflows are complete. |

---

## 4. Non-Functional Requirements

| ID | Category | Target / Rule | Mapped Checkpoints |
|---|---|---|---|
| **NFR-01** | Correctness | Hard constraints deterministic & unit/property-tested; AI never marks a plan valid | CP-51–CP-64, CP-80 |
| **NFR-02** | Security & Privacy | Tenant isolation, Zod input validation, no secrets in client/logs, no AI-inferred gender | CP-49, CP-72–CP-76 |
| **NFR-03** | Reliability | Autosave with visible status; failed jobs preserve input and allow retry | CP-20, CP-30, CP-48 |
| **NFR-04** | Performance | API reads p95 < 500 ms; canvas feedback < 100 ms; pilot solver < 5 s | CP-78 |
| **NFR-05** | Accessibility | WCAG 2.2 AA target; keyboard alternatives for all drag-and-drop actions | CP-18, CP-69, CP-84 |
| **NFR-06** | Compatibility | Current & previous major Chrome, Edge, Firefox, Safari; mobile & desktop | CP-17, CP-84 |
| **NFR-07** | Maintainability | Modular monolith (`Next.js App Router + Route Handlers + TypeScript`); strict types | CP-03, CP-06, CP-07 |

---

## 5. Hackathon MVP vs. Production Enhancements

- **Hackathon MVP (Critical Path):** App foundation (`CP-04`–`CP-20`), shared types/Zod/local persistence (`CP-21`–`CP-34`), CSV/manual inputs (`CP-41`–`CP-43`), deterministic rule engine & all 4 workflow engines (`CP-51`–`CP-64`), end-to-end UX + canvas + undo + export (`CP-65`–`CP-71`), core tests & build gate (`CP-80`, `CP-82`, `CP-83`, `CP-85`).
- **Production Enhancements (Conditional / Phase 2):** Full multi-tenant auth & RLS (`CP-25`–`CP-27`, `CP-72`–`CP-73`), multimodal Gemini PDF/image extraction & voice (`CP-36`, `CP-44`–`CP-47`), rate limiting & observability (`CP-40`, `CP-77`), backup/restore & cloud deployment (`CP-79`, `CP-86`–`CP-90`).

---

## 6. Explicit Exclusions (Out of Scope)

- Automatic ERP integrations or scraping institutional portals.
- Autonomous publication without human approval.
- AI-inferred sensitive attributes (e.g., inferring gender from names/photos).
- Native mobile applications.
- Microservices, NestJS, Redis, BullMQ, or Kubernetes before scale evidence.
- Payments/subscriptions unless separately approved.

---

## 7. Flagged Unresolved Assumptions (Requires Owner Decision Before Production Freeze)

1. Single-college hackathon demo first vs. multi-institution tenancy in initial production release.
2. Pilot dataset scale limits (max roster size, rooms/seats, timetable horizon).
3. Institution SSO requirement vs. email/password + invitations.
4. Browser-native Web Speech API only vs. budgeted server-side speech provider.
5. Hosting provider and monthly budget target.
