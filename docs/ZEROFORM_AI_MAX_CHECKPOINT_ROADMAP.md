# ZeroForm AI — Maximum-Detail Development Checkpoint Plan

## Purpose
This package breaks ZeroForm AI into **91 small, reviewable checkpoints (CP-00 to CP-90)** spanning product discovery, frontend, backend, database, AI, scheduling engines, security, QA, DevOps and handover.

## Product workflows
1. CBCS Course Planner
2. Exam Seating Arrangement
3. Student Arrangement
4. Teacher Class Schedule

## Baseline technical direction
- Frontend: Next.js App Router, React, TypeScript, Tailwind CSS.
- Backend: Next.js Route Handlers and server-side service modules.
- Validation/contracts: Zod and shared TypeScript domain types.
- Scheduling: deterministic TypeScript validation and bounded heuristic generation.
- Persistence: repository adapter; local/demo adapter first, Supabase PostgreSQL when credentials and setup are ready.
- AI: server-side provider adapter (Gemini when configured); AI proposes/extracts, deterministic code validates.
- Tests: Vitest, React Testing Library and Playwright/equivalent where available.
- Deployment: prepare only; deploy only after explicit approval.

Do not add microservices, NestJS, Redis, BullMQ or an ORM unless the existing repository already uses them successfully and there is a clear need.

## Important scope note
The 12-hour hackathon target remains the delivery constraint. These 91 checkpoints are a **maximum-granularity roadmap**, not a claim that all 91 can be fully implemented in 12 hours. For a 12-hour event, use the critical path and timebox optional AI, authentication, persistence and advanced hardening. Do not cut one of the four workflow demos before cutting optional enhancements.

## Mandatory agent workflow
For every checkpoint:
1. Read this master plan and the checkpoint file.
2. Inspect the existing implementation before editing.
3. State the exact files expected to change and the approach.
4. Implement only that checkpoint; do not silently start the next one.
5. Run relevant unit, integration, type, lint and build checks.
6. Start the local application and inspect the changed flow in a browser when UI is affected.
7. Fix regressions introduced by the checkpoint.
8. Report files changed, commands run, test results, screenshots/evidence where possible, known limitations and remaining risks.
9. Mark the checkpoint complete only when acceptance criteria pass.
10. Stop and request user approval before beginning the next checkpoint.

## Permission gates
- Never delete or rewrite existing working features without explaining why and obtaining approval.
- Never commit, push, create a pull request, publish or deploy unless the user explicitly approves that specific action.
- Preparing deployment configuration is not permission to deploy.
- Never expose secrets in source code, logs, screenshots or client bundles.
- Use synthetic student, teacher and exam data in development/demo environments.

## Checkpoint index

### PHASE 00 — PROJECT AUDIT & CONTROL
- [CP-00 — Repository and project audit](checkpoints/CP-00_repository-and-project-audit.md)
- [CP-01 — Requirements and scope freeze](checkpoints/CP-01_requirements-and-scope-freeze.md)
- [CP-02 — Checkpoint execution protocol](checkpoints/CP-02_checkpoint-execution-protocol.md)
- [CP-03 — Architecture decision record](checkpoints/CP-03_architecture-decision-record.md)

### PHASE 01 — DEVELOPMENT ENVIRONMENT & FOUNDATION
- [CP-04 — Runtime and package manager setup](checkpoints/CP-04_runtime-and-package-manager-setup.md)
- [CP-05 — Environment variable contract](checkpoints/CP-05_environment-variable-contract.md)
- [CP-06 — Code quality and formatting](checkpoints/CP-06_code-quality-and-formatting.md)
- [CP-07 — Application folder architecture](checkpoints/CP-07_application-folder-architecture.md)
- [CP-08 — Global design tokens and styling foundation](checkpoints/CP-08_global-design-tokens-and-styling-foundation.md)
- [CP-09 — Shared application shell](checkpoints/CP-09_shared-application-shell.md)
- [CP-10 — Route map and navigation](checkpoints/CP-10_route-map-and-navigation.md)

### PHASE 02 — FRONTEND DESIGN SYSTEM & EXPERIENCE
- [CP-11 — Reusable UI primitives](checkpoints/CP-11_reusable-ui-primitives.md)
- [CP-12 — Form and validation experience](checkpoints/CP-12_form-and-validation-experience.md)
- [CP-13 — Landing page](checkpoints/CP-13_landing-page.md)
- [CP-14 — Dashboard overview](checkpoints/CP-14_dashboard-overview.md)
- [CP-15 — Workspace creation flow](checkpoints/CP-15_workspace-creation-flow.md)
- [CP-16 — Shared workspace layout](checkpoints/CP-16_shared-workspace-layout.md)
- [CP-17 — Responsive and mobile layout](checkpoints/CP-17_responsive-and-mobile-layout.md)
- [CP-18 — Accessibility baseline](checkpoints/CP-18_accessibility-baseline.md)
- [CP-19 — Frontend state management](checkpoints/CP-19_frontend-state-management.md)
- [CP-20 — Frontend error, loading and empty states](checkpoints/CP-20_frontend-error-loading-and-empty-states.md)

### PHASE 03 — DATABASE & DATA CONTRACTS
- [CP-21 — Domain model and entity glossary](checkpoints/CP-21_domain-model-and-entity-glossary.md)
- [CP-22 — Shared TypeScript domain types](checkpoints/CP-22_shared-typescript-domain-types.md)
- [CP-23 — Zod schema library](checkpoints/CP-23_zod-schema-library.md)
- [CP-24 — Database provider decision and adapter](checkpoints/CP-24_database-provider-decision-and-adapter.md)
- [CP-25 — Relational schema and migrations](checkpoints/CP-25_relational-schema-and-migrations.md)
- [CP-26 — Database indexes and constraints](checkpoints/CP-26_database-indexes-and-constraints.md)
- [CP-27 — Row-level security and access policy](checkpoints/CP-27_row-level-security-and-access-policy.md)
- [CP-28 — Repository/data access layer](checkpoints/CP-28_repository-data-access-layer.md)
- [CP-29 — Seed and sample datasets](checkpoints/CP-29_seed-and-sample-datasets.md)
- [CP-30 — Persistence, autosave and versioning](checkpoints/CP-30_persistence-autosave-and-versioning.md)

### PHASE 04 — BACKEND PLATFORM & API
- [CP-31 — Server service architecture](checkpoints/CP-31_server-service-architecture.md)
- [CP-32 — API response and error standard](checkpoints/CP-32_api-response-and-error-standard.md)
- [CP-33 — Workspace CRUD API](checkpoints/CP-33_workspace-crud-api.md)
- [CP-34 — Dataset import API](checkpoints/CP-34_dataset-import-api.md)
- [CP-35 — Rule interpretation API](checkpoints/CP-35_rule-interpretation-api.md)
- [CP-36 — Document extraction API](checkpoints/CP-36_document-extraction-api.md)
- [CP-37 — Validation API](checkpoints/CP-37_validation-api.md)
- [CP-38 — Generation API](checkpoints/CP-38_generation-api.md)
- [CP-39 — Export API and file generation](checkpoints/CP-39_export-api-and-file-generation.md)
- [CP-40 — API rate limits and abuse controls](checkpoints/CP-40_api-rate-limits-and-abuse-controls.md)

### PHASE 05 — INPUT, IMPORT & AI CAPABILITIES
- [CP-41 — CSV template and mapping UI](checkpoints/CP-41_csv-template-and-mapping-ui.md)
- [CP-42 — CSV parser and normalization](checkpoints/CP-42_csv-parser-and-normalization.md)
- [CP-43 — Manual data entry](checkpoints/CP-43_manual-data-entry.md)
- [CP-44 — AI provider adapter](checkpoints/CP-44_ai-provider-adapter.md)
- [CP-45 — Structured AI extraction](checkpoints/CP-45_structured-ai-extraction.md)
- [CP-46 — AI rule interpretation and confirmation](checkpoints/CP-46_ai-rule-interpretation-and-confirmation.md)
- [CP-47 — Voice input enhancement](checkpoints/CP-47_voice-input-enhancement.md)
- [CP-48 — AI fallback and graceful degradation](checkpoints/CP-48_ai-fallback-and-graceful-degradation.md)
- [CP-49 — Prompt safety and data minimization](checkpoints/CP-49_prompt-safety-and-data-minimization.md)
- [CP-50 — Import provenance and user correction](checkpoints/CP-50_import-provenance-and-user-correction.md)

### PHASE 06 — SCHEDULING, ALLOCATION & VALIDATION ENGINE
- [CP-51 — Constraint taxonomy and rule engine](checkpoints/CP-51_constraint-taxonomy-and-rule-engine.md)
- [CP-52 — Time and resource primitives](checkpoints/CP-52_time-and-resource-primitives.md)
- [CP-53 — CBCS course planner model](checkpoints/CP-53_cbcs-course-planner-model.md)
- [CP-54 — CBCS conflict validation](checkpoints/CP-54_cbcs-conflict-validation.md)
- [CP-55 — CBCS schedule generation](checkpoints/CP-55_cbcs-schedule-generation.md)
- [CP-56 — Exam seating data model](checkpoints/CP-56_exam-seating-data-model.md)
- [CP-57 — Exam seating validation and generation](checkpoints/CP-57_exam-seating-validation-and-generation.md)
- [CP-58 — Student arrangement data model](checkpoints/CP-58_student-arrangement-data-model.md)
- [CP-59 — Student grouping engine](checkpoints/CP-59_student-grouping-engine.md)
- [CP-60 — Teacher schedule data model](checkpoints/CP-60_teacher-schedule-data-model.md)
- [CP-61 — Teacher timetable generation](checkpoints/CP-61_teacher-timetable-generation.md)
- [CP-62 — Shared solver strategy](checkpoints/CP-62_shared-solver-strategy.md)
- [CP-63 — Cross-workflow validation report](checkpoints/CP-63_cross-workflow-validation-report.md)
- [CP-64 — Manual edit, lock and revalidation](checkpoints/CP-64_manual-edit-lock-and-revalidation.md)

### PHASE 07 — WORKFLOW COMPLETION & USER EXPERIENCE
- [CP-65 — CBCS workflow end-to-end](checkpoints/CP-65_cbcs-workflow-end-to-end.md)
- [CP-66 — Exam seating workflow end-to-end](checkpoints/CP-66_exam-seating-workflow-end-to-end.md)
- [CP-67 — Student arrangement workflow end-to-end](checkpoints/CP-67_student-arrangement-workflow-end-to-end.md)
- [CP-68 — Teacher schedule workflow end-to-end](checkpoints/CP-68_teacher-schedule-workflow-end-to-end.md)
- [CP-69 — Unified result canvas](checkpoints/CP-69_unified-result-canvas.md)
- [CP-70 — Undo, redo and change history](checkpoints/CP-70_undo-redo-and-change-history.md)
- [CP-71 — Print and export experience](checkpoints/CP-71_print-and-export-experience.md)

### PHASE 08 — SECURITY, PRIVACY & RELIABILITY
- [CP-72 — Authentication decision and implementation](checkpoints/CP-72_authentication-decision-and-implementation.md)
- [CP-73 — Authorization and ownership checks](checkpoints/CP-73_authorization-and-ownership-checks.md)
- [CP-74 — Input and file security](checkpoints/CP-74_input-and-file-security.md)
- [CP-75 — Secrets and dependency security](checkpoints/CP-75_secrets-and-dependency-security.md)
- [CP-76 — Privacy and data retention](checkpoints/CP-76_privacy-and-data-retention.md)
- [CP-77 — Observability and audit events](checkpoints/CP-77_observability-and-audit-events.md)
- [CP-78 — Performance and resilience](checkpoints/CP-78_performance-and-resilience.md)
- [CP-79 — Backup and recovery strategy](checkpoints/CP-79_backup-and-recovery-strategy.md)

### PHASE 09 — TESTING, RELEASE & OPERATIONS
- [CP-80 — Unit test coverage for domain rules](checkpoints/CP-80_unit-test-coverage-for-domain-rules.md)
- [CP-81 — Backend integration tests](checkpoints/CP-81_backend-integration-tests.md)
- [CP-82 — Frontend component and interaction tests](checkpoints/CP-82_frontend-component-and-interaction-tests.md)
- [CP-83 — End-to-end browser suite](checkpoints/CP-83_end-to-end-browser-suite.md)
- [CP-84 — Cross-browser and responsive QA](checkpoints/CP-84_cross-browser-and-responsive-qa.md)
- [CP-85 — Build, lint and typecheck gate](checkpoints/CP-85_build-lint-and-typecheck-gate.md)
- [CP-86 — Deployment configuration](checkpoints/CP-86_deployment-configuration.md)
- [CP-87 — Release candidate review](checkpoints/CP-87_release-candidate-review.md)
- [CP-88 — Demo script and presentation assets](checkpoints/CP-88_demo-script-and-presentation-assets.md)
- [CP-89 — User documentation and handover](checkpoints/CP-89_user-documentation-and-handover.md)
- [CP-90 — Final approval, Git and deployment gate](checkpoints/CP-90_final-approval-git-and-deployment-gate.md)

## Recommended 12-hour critical path
Prioritize: CP-00 to CP-20 (minimum app foundation), CP-21 to CP-34 (schemas, persistence choice and API basics), CP-41 to CP-43 (usable inputs), CP-51 to CP-64 (validation and all four allocation engines), CP-65 to CP-71 (end-to-end workflow UX), then CP-80/82/83/85/87/88. Treat full auth, production RLS, document AI, voice, backup automation and deployment as conditional based on time and infrastructure.

## Definition of done
A checkpoint is done only when its stated deliverable exists, acceptance criteria are met, relevant tests pass, local browser behavior is reviewed where applicable, no known regression remains, and the user has received a completion report.

# Detailed checkpoint specifications

---

# CP-00 — Repository and project audit

**Phase:** PHASE 00 — PROJECT AUDIT & CONTROL

## Objective
Inspect the existing repository, folder structure, package manager, framework versions, scripts, current UI, existing API routes, database setup, environment files, tests and Git status. Do not overwrite working code.

## Deliverables
A written audit identifies what exists, what is missing, risks, and the safest next checkpoint. No files are changed except an optional audit report.

## Verification
Review repository tree; run existing tests/build without changing project state.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-01 — Requirements and scope freeze

**Phase:** PHASE 00 — PROJECT AUDIT & CONTROL

## Objective
Translate the approved ZeroForm AI concept into user roles, four workflow journeys, functional requirements, non-functional requirements, assumptions and exclusions. Separate hackathon MVP from later production enhancements.

## Deliverables
A traceable requirements list maps every feature to one or more checkpoints and acceptance criteria.

## Verification
Review all four user journeys against the approved scope; flag unresolved assumptions.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-02 — Checkpoint execution protocol

**Phase:** PHASE 00 — PROJECT AUDIT & CONTROL

## Objective
Establish one-checkpoint-at-a-time rules: inspect, plan, implement, test, browser-review, fix, report and request approval. Define stop conditions and evidence required for completion.

## Deliverables
Agent cannot silently skip checkpoints, bulk-generate unrelated features, commit, push or deploy without permission.

## Verification
Run a dry-run status report for CP-00/CP-01; verify no unapproved Git or deployment action.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-03 — Architecture decision record

**Phase:** PHASE 00 — PROJECT AUDIT & CONTROL

## Objective
Document the selected architecture: Next.js App Router, React, TypeScript, Tailwind, Route Handlers, Zod, deterministic TypeScript solver and persistence adapter. Use Supabase/PostgreSQL only when credentials and setup are ready; otherwise use a local demo adapter.

## Deliverables
Architecture diagram, decision log, dependency boundaries and fallback choices are documented.

## Verification
Check architecture consistency and ensure no unnecessary microservices, Redis, NestJS or ORM are added.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-04 — Runtime and package manager setup

**Phase:** PHASE 01 — DEVELOPMENT ENVIRONMENT & FOUNDATION

## Objective
Confirm Node.js and package manager versions, lockfile, scripts, TypeScript configuration and reproducible install instructions.

## Deliverables
A clean install succeeds using the committed lockfile and documented runtime.

## Verification
Run install, lint, typecheck and build scripts; record baseline.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-05 — Environment variable contract

**Phase:** PHASE 01 — DEVELOPMENT ENVIRONMENT & FOUNDATION

## Objective
Create `.env.example`, validate required variables at startup and separate public from server-only secrets. Never expose AI or database secrets to browser bundles.

## Deliverables
Missing required configuration produces a clear safe error; example file contains placeholders only.

## Verification
Scan client bundle/config references for secret leakage; test missing-variable behavior.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-06 — Code quality and formatting

**Phase:** PHASE 01 — DEVELOPMENT ENVIRONMENT & FOUNDATION

## Objective
Configure ESLint, formatter, TypeScript strictness and consistent import/path aliases without changing application behavior.

## Deliverables
Lint and typecheck scripts are reliable and documented.

## Verification
Run lint/typecheck; fix only configuration-caused issues.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-07 — Application folder architecture

**Phase:** PHASE 01 — DEVELOPMENT ENVIRONMENT & FOUNDATION

## Objective
Create or normalize feature-based folders for app routes, components, features, server services, schemas, adapters, tests and shared types.

## Deliverables
Folder boundaries are clear; UI components do not directly access database credentials or AI providers.

## Verification
Check import boundaries and build.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-08 — Global design tokens and styling foundation

**Phase:** PHASE 01 — DEVELOPMENT ENVIRONMENT & FOUNDATION

## Objective
Set typography, spacing, color tokens, radius, shadows, focus rings, breakpoints and theme strategy using Tailwind/CSS variables.

## Deliverables
A consistent design system is available and renders correctly across supported screen sizes.

## Verification
Inspect landing and workspace shell at mobile, tablet and desktop widths.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-09 — Shared application shell

**Phase:** PHASE 01 — DEVELOPMENT ENVIRONMENT & FOUNDATION

## Objective
Implement root layout, metadata defaults, global error boundary, loading state, not-found page and application navigation shell.

## Deliverables
All routes share consistent layout and graceful loading/error states.

## Verification
Visit all route types; test unknown route and simulated loading/error.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-10 — Route map and navigation

**Phase:** PHASE 01 — DEVELOPMENT ENVIRONMENT & FOUNDATION

## Objective
Create public landing, dashboard/workspace entry and four workflow routes. Add active navigation, breadcrumbs and route-level loading states.

## Deliverables
Every navigation item leads to a real route; no dead buttons or placeholder links.

## Verification
Browser-test every link and direct URL refresh.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-11 — Reusable UI primitives

**Phase:** PHASE 02 — FRONTEND DESIGN SYSTEM & EXPERIENCE

## Objective
Build accessible buttons, inputs, selects, dialogs, tabs, cards, badges, tooltips, tables, dropdowns, toasts and skeletons.

## Deliverables
Reusable components have consistent variants, disabled/loading states and keyboard behavior.

## Verification
Component-level tests for variants, keyboard focus and disabled states.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-12 — Form and validation experience

**Phase:** PHASE 02 — FRONTEND DESIGN SYSTEM & EXPERIENCE

## Objective
Create shared form field patterns with labels, helper text, inline errors, required indicators and Zod-compatible client validation.

## Deliverables
Forms clearly explain invalid or missing data and preserve user input after errors.

## Verification
Test valid, invalid, empty and boundary-value form submissions.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-13 — Landing page

**Phase:** PHASE 02 — FRONTEND DESIGN SYSTEM & EXPERIENCE

## Objective
Build product explanation, value proposition, workflow overview, how-it-works section, trust/limitations messaging and clear CTA.

## Deliverables
Landing page communicates the product without unsupported claims and links to the app.

## Verification
Responsive browser review; verify CTA and navigation.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-14 — Dashboard overview

**Phase:** PHASE 02 — FRONTEND DESIGN SYSTEM & EXPERIENCE

## Objective
Build workspace overview with workflow cards, recent workspaces, status, quick actions and empty states.

## Deliverables
Dashboard routes users to all four workflows and communicates whether data is sample, saved or unsaved.

## Verification
Test first-time, populated and empty dashboard states.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-15 — Workspace creation flow

**Phase:** PHASE 02 — FRONTEND DESIGN SYSTEM & EXPERIENCE

## Objective
Create a guided flow to select workflow type, enter workspace name, choose sample/import/manual input and create a workspace.

## Deliverables
User can start each of the four workflows with a clear next step.

## Verification
Test each workflow entry path and cancellation/back navigation.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-16 — Shared workspace layout

**Phase:** PHASE 02 — FRONTEND DESIGN SYSTEM & EXPERIENCE

## Objective
Build the common workspace header, input panel, constraint panel, results canvas, validation summary and action toolbar.

## Deliverables
All workflows reuse a consistent workspace structure without forcing identical domain fields.

## Verification
Open each workflow and verify the correct panels and titles.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-17 — Responsive and mobile layout

**Phase:** PHASE 02 — FRONTEND DESIGN SYSTEM & EXPERIENCE

## Objective
Adapt navigation, forms, tables, canvas and toolbars for narrow screens; provide scroll and stacked layouts where needed.

## Deliverables
Core workflow tasks remain usable on mobile and tablet without horizontal overflow.

## Verification
Test at representative mobile/tablet/desktop viewport widths.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-18 — Accessibility baseline

**Phase:** PHASE 02 — FRONTEND DESIGN SYSTEM & EXPERIENCE

## Objective
Add semantic landmarks, accessible names, keyboard navigation, focus management, contrast and reduced-motion support.

## Deliverables
Critical workflows can be operated without a mouse and screen readers receive meaningful labels.

## Verification
Keyboard-only walkthrough; automated accessibility scan; remediate critical issues.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-19 — Frontend state management

**Phase:** PHASE 02 — FRONTEND DESIGN SYSTEM & EXPERIENCE

## Objective
Define state ownership for active workspace, input data, constraints, generated output, validation report, dirty state and undoable edits.

## Deliverables
State transitions are predictable and do not lose unsaved work unexpectedly.

## Verification
Test reset, edit, generate, lock, unlock and revalidate transitions.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-20 — Frontend error, loading and empty states

**Phase:** PHASE 02 — FRONTEND DESIGN SYSTEM & EXPERIENCE

## Objective
Implement consistent skeletons, retry actions, network error messages, empty data states and non-blocking notifications.

## Deliverables
Every async action has loading, success and failure feedback.

## Verification
Simulate failed requests, slow responses and empty API results.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-21 — Domain model and entity glossary

**Phase:** PHASE 03 — DATABASE & DATA CONTRACTS

## Objective
Define users (if authentication is enabled), workspaces, workflow types, input datasets, constraints, generated schedules, validation reports and audit events.

## Deliverables
Entity glossary and relationship diagram are approved before persistence implementation.

## Verification
Review naming, ownership, lifecycle and deletion behavior.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-22 — Shared TypeScript domain types

**Phase:** PHASE 03 — DATABASE & DATA CONTRACTS

## Objective
Define canonical shared types for workspace envelope, workflow payloads, constraints, assignments, validation findings and generation metadata.

## Deliverables
Frontend and backend share versioned types without unsafe `any` shortcuts.

## Verification
Run typecheck and compile-time contract tests.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-23 — Zod schema library

**Phase:** PHASE 03 — DATABASE & DATA CONTRACTS

## Objective
Create runtime schemas for all API inputs/outputs and all four workflow payloads, including limits and enumerations.

## Deliverables
Untrusted input is validated at boundaries and produces structured errors.

## Verification
Test valid/invalid payloads, unknown fields and boundary values.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-24 — Database provider decision and adapter

**Phase:** PHASE 03 — DATABASE & DATA CONTRACTS

## Objective
Implement a persistence interface with local/demo adapter first; add Supabase PostgreSQL adapter only if credentials and time permit.

## Deliverables
Business logic depends on repository interfaces, not provider-specific calls.

## Verification
Run the same repository contract tests against available adapters.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-25 — Relational schema and migrations

**Phase:** PHASE 03 — DATABASE & DATA CONTRACTS

## Objective
Design tables for workspaces, workspace versions, datasets, constraints, generated results and validation reports. Use JSONB for versioned workflow payloads where appropriate.

## Deliverables
Schema supports workspace ownership, workflow type, timestamps and version history without over-normalizing hackathon data.

## Verification
Apply migrations to a clean database and verify constraints/indexes.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-26 — Database indexes and constraints

**Phase:** PHASE 03 — DATABASE & DATA CONTRACTS

## Objective
Add indexes for workspace owner, workflow type, updated timestamp and foreign-key lookups; enforce valid status and ownership relations.

## Deliverables
Common reads are indexed and invalid relationships are rejected by the database.

## Verification
Inspect query plans for primary workspace queries; test foreign-key failures.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-27 — Row-level security and access policy

**Phase:** PHASE 03 — DATABASE & DATA CONTRACTS

## Objective
If user accounts are enabled, configure RLS so users can access only their own records. If demo-only, document that the demo store is not multi-user secure.

## Deliverables
No private workspace is readable by another user in authenticated mode.

## Verification
Test owner access, cross-user denial and unauthenticated denial.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-28 — Repository/data access layer

**Phase:** PHASE 03 — DATABASE & DATA CONTRACTS

## Objective
Implement create, read, update, list, version and delete operations through typed repository interfaces.

## Deliverables
Route handlers and services do not embed raw database logic.

## Verification
Repository unit/contract tests, including missing record and conflict cases.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-29 — Seed and sample datasets

**Phase:** PHASE 03 — DATABASE & DATA CONTRACTS

## Objective
Create realistic synthetic datasets for all four workflows with varied sizes and deliberate conflicts for demo and tests.

## Deliverables
Each workflow can be demonstrated without real student or institutional data.

## Verification
Validate seeds against schemas and ensure no personal real-world data.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-30 — Persistence, autosave and versioning

**Phase:** PHASE 03 — DATABASE & DATA CONTRACTS

## Objective
Implement explicit save/autosave policy, dirty-state indicators and safe version snapshots before generation or major edits.

## Deliverables
Users can reload a saved workspace and recover the latest confirmed version.

## Verification
Test save, reload, concurrent update conflict and failed-save recovery.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-31 — Server service architecture

**Phase:** PHASE 04 — BACKEND PLATFORM & API

## Objective
Create server-only services for workspace, import, interpretation, generation, validation and export. Keep route handlers thin.

## Deliverables
Business rules live in testable service modules and provider secrets stay server-side.

## Verification
Import services in tests; verify no client-side server module leakage.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-32 — API response and error standard

**Phase:** PHASE 04 — BACKEND PLATFORM & API

## Objective
Define consistent success/error envelopes, validation error shape, request IDs and safe public error messages.

## Deliverables
All endpoints return predictable status codes and structured responses.

## Verification
Test malformed body, unauthorized, not-found, conflict and internal error.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-33 — Workspace CRUD API

**Phase:** PHASE 04 — BACKEND PLATFORM & API

## Objective
Implement create, list, get, update and delete workspace endpoints with schema validation and ownership checks where applicable.

## Deliverables
Dashboard and workspace screens can use real API contracts.

## Verification
API integration tests for CRUD, invalid payloads and access control.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-34 — Dataset import API

**Phase:** PHASE 04 — BACKEND PLATFORM & API

## Objective
Implement validated upload/import endpoint for supported CSV files; enforce file size, type, row count and parsing limits.

## Deliverables
Import endpoint returns normalized records and actionable row-level errors.

## Verification
Test valid CSV, malformed CSV, oversized file and unsupported type.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-35 — Rule interpretation API

**Phase:** PHASE 04 — BACKEND PLATFORM & API

## Objective
Implement endpoint to convert user-entered typed instructions into proposed structured constraints; mark uncertain interpretations for confirmation.

## Deliverables
AI output is treated as a suggestion and never silently applied as verified policy.

## Verification
Test ambiguous, unsupported and malicious instructions.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-36 — Document extraction API

**Phase:** PHASE 04 — BACKEND PLATFORM & API

## Objective
Implement optional server-side document extraction for PDF/image input when provider and time allow; return extracted fields with confidence/provenance.

## Deliverables
Extraction is bounded, validated and correctable by the user; fallback remains available.

## Verification
Test supported, corrupted, oversized and low-confidence documents.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-37 — Validation API

**Phase:** PHASE 04 — BACKEND PLATFORM & API

## Objective
Implement endpoint to validate normalized input and generated result against deterministic rules.

## Deliverables
Validation response identifies severity, entity references and actionable explanation.

## Verification
Integration tests for each known conflict category.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-38 — Generation API

**Phase:** PHASE 04 — BACKEND PLATFORM & API

## Objective
Implement bounded generation endpoint with progress/status semantics suitable for the selected runtime; prevent unbounded compute.

## Deliverables
Generation returns a result, warnings or a clear infeasibility/timeout response.

## Verification
Test small, medium, impossible and timeout scenarios.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-39 — Export API and file generation

**Phase:** PHASE 04 — BACKEND PLATFORM & API

## Objective
Generate CSV exports and print-friendly output from validated result data; keep export formatting deterministic.

## Deliverables
Export contains the current version and correct workflow-specific columns.

## Verification
Snapshot tests and open exported files to verify headers/content.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-40 — API rate limits and abuse controls

**Phase:** PHASE 04 — BACKEND PLATFORM & API

## Objective
Add request size limits, basic per-session/user rate limiting where supported, timeouts and safe retry rules.

## Deliverables
Expensive AI and generation endpoints cannot be triggered without bounds.

## Verification
Test rate-limit response, timeout and retry behavior.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-41 — CSV template and mapping UI

**Phase:** PHASE 05 — INPUT, IMPORT & AI CAPABILITIES

## Objective
Provide downloadable templates, column mapping, preview, duplicate detection and correction before import.

## Deliverables
Users can map unfamiliar CSV headers to required fields before committing import.

## Verification
Test alternate headers, missing columns and duplicate rows.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-42 — CSV parser and normalization

**Phase:** PHASE 05 — INPUT, IMPORT & AI CAPABILITIES

## Objective
Normalize dates, time formats, IDs, room labels and empty values using explicit rules; preserve original source values for review.

## Deliverables
Imported data is traceable and normalization errors are visible.

## Verification
Test timezone/time-format edge cases and invalid rows.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-43 — Manual data entry

**Phase:** PHASE 05 — INPUT, IMPORT & AI CAPABILITIES

## Objective
Build workflow-specific add/edit forms so users can proceed without file import or AI.

## Deliverables
Every required entity can be created manually and validated.

## Verification
Complete each workflow using manual entry only.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-44 — AI provider adapter

**Phase:** PHASE 05 — INPUT, IMPORT & AI CAPABILITIES

## Objective
Create a server-side provider abstraction for Gemini or configured model; isolate provider-specific request/response code.

## Deliverables
Provider can be replaced or disabled without changing workflow services.

## Verification
Mock provider tests; verify secrets never appear in browser/network responses.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-45 — Structured AI extraction

**Phase:** PHASE 05 — INPUT, IMPORT & AI CAPABILITIES

## Objective
Prompt the model to produce schema-constrained JSON from supported source content; validate and reject malformed outputs.

## Deliverables
Only schema-valid extracted data is passed to the application; low-confidence fields require review.

## Verification
Test valid JSON, malformed JSON, hallucinated fields and missing required data.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-46 — AI rule interpretation and confirmation

**Phase:** PHASE 05 — INPUT, IMPORT & AI CAPABILITIES

## Objective
Convert typed natural-language rules into proposed constraints with source text, confidence and confirmation status.

## Deliverables
User sees and confirms interpreted constraints before generation.

## Verification
Test clear, ambiguous, contradictory and unsupported instructions.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-47 — Voice input enhancement

**Phase:** PHASE 05 — INPUT, IMPORT & AI CAPABILITIES

## Objective
Add browser speech recognition as progressive enhancement for typed rule entry; always keep text input available.

## Deliverables
Voice is optional and failure does not block the workflow.

## Verification
Test permission denied, unsupported browser and transcription correction.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-48 — AI fallback and graceful degradation

**Phase:** PHASE 05 — INPUT, IMPORT & AI CAPABILITIES

## Objective
When provider is unavailable, allow sample data, manual entry and deterministic validation; clearly label AI-dependent features as unavailable.

## Deliverables
No core workflow is blocked by AI outage or missing API key.

## Verification
Disable provider and complete all four workflows using fallback paths.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-49 — Prompt safety and data minimization

**Phase:** PHASE 05 — INPUT, IMPORT & AI CAPABILITIES

## Objective
Treat documents and user text as untrusted; prevent prompt injection from changing system behavior; send only required data to provider.

## Deliverables
AI cannot execute actions, access secrets or bypass deterministic validation.

## Verification
Adversarial prompt tests and review of provider payload contents.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-50 — Import provenance and user correction

**Phase:** PHASE 05 — INPUT, IMPORT & AI CAPABILITIES

## Objective
Show source filename/row/page where available, extracted value, confidence and user correction history.

## Deliverables
Users can review and correct imported content before it affects generation.

## Verification
Edit extracted values and confirm provenance remains linked.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-51 — Constraint taxonomy and rule engine

**Phase:** PHASE 06 — SCHEDULING, ALLOCATION & VALIDATION ENGINE

## Objective
Define hard constraints, soft preferences, priority levels, validation codes and human-readable explanations shared across workflows.

## Deliverables
Each rule has a stable identifier, scope, severity and test case.

## Verification
Review rule catalogue for completeness and duplicate/conflicting definitions.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-52 — Time and resource primitives

**Phase:** PHASE 06 — SCHEDULING, ALLOCATION & VALIDATION ENGINE

## Objective
Implement reusable time intervals, date ranges, room/resource IDs, availability windows and overlap detection.

## Deliverables
Time and resource comparisons are timezone-aware and deterministic.

## Verification
Unit tests for adjacency, overlap, boundaries and overnight intervals.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-53 — CBCS course planner model

**Phase:** PHASE 06 — SCHEDULING, ALLOCATION & VALIDATION ENGINE

## Objective
Model courses, sections, credits, faculty, rooms, slots, prerequisites and student/course selections required by the agreed MVP.

## Deliverables
Course planner payload validates and supports the agreed collision checks.

## Verification
Schema and fixture tests for complete and incomplete course data.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-54 — CBCS conflict validation

**Phase:** PHASE 06 — SCHEDULING, ALLOCATION & VALIDATION ENGINE

## Objective
Detect teacher, room, student and time collisions plus configured credit/availability violations.

## Deliverables
Conflicts identify affected courses, resources and time slots.

## Verification
Positive/negative tests for every configured CBCS rule.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-55 — CBCS schedule generation

**Phase:** PHASE 06 — SCHEDULING, ALLOCATION & VALIDATION ENGINE

## Objective
Build a bounded heuristic generator that assigns courses to available rooms/slots while respecting hard constraints and honoring soft preferences where possible.

## Deliverables
Generator returns a valid schedule or clear unsatisfied constraints; it does not claim global optimality.

## Verification
Test repeatability, collision-free output and impossible input.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-56 — Exam seating data model

**Phase:** PHASE 06 — SCHEDULING, ALLOCATION & VALIDATION ENGINE

## Objective
Model candidates, exam sessions, rooms, seat coordinates, blocked seats, capacity and any explicit separation rules.

## Deliverables
Seat identity and candidate identity are unique within the relevant scope.

## Verification
Schema tests for duplicate candidates/seats and capacity boundaries.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-57 — Exam seating validation and generation

**Phase:** PHASE 06 — SCHEDULING, ALLOCATION & VALIDATION ENGINE

## Objective
Allocate candidates to available seats, respect blocked seats and explicit adjacency/separation constraints, and report unseated candidates.

## Deliverables
Output is reproducible and every candidate/seat is accounted for.

## Verification
Test full/over-capacity rooms, blocked seats and separation constraints.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-58 — Student arrangement data model

**Phase:** PHASE 06 — SCHEDULING, ALLOCATION & VALIDATION ENGINE

## Objective
Model students, groups/teams, group capacity and explicitly supplied composition constraints; avoid inferring sensitive attributes.

## Deliverables
Student records are unique and grouping criteria are explicit, explainable and user-provided.

## Verification
Test duplicate students, group size and missing/invalid criteria.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-59 — Student grouping engine

**Phase:** PHASE 06 — SCHEDULING, ALLOCATION & VALIDATION ENGINE

## Objective
Generate groups under configured capacity and composition rules, support locked assignments and explain unassigned records.

## Deliverables
No student is silently dropped or duplicated; impossible constraints are surfaced.

## Verification
Test balanced and constrained groups, locked entries and infeasible requests.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-60 — Teacher schedule data model

**Phase:** PHASE 06 — SCHEDULING, ALLOCATION & VALIDATION ENGINE

## Objective
Model teachers, subjects, classes, availability, workload limits, rooms and time slots.

## Deliverables
Teacher workload and availability are represented in a consistent typed structure.

## Verification
Schema and fixture tests for overlapping and missing availability.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-61 — Teacher timetable generation

**Phase:** PHASE 06 — SCHEDULING, ALLOCATION & VALIDATION ENGINE

## Objective
Assign classes to teachers, rooms and slots while respecting availability, workload and collision rules.

## Deliverables
Generated timetable passes hard validation or reports unresolved assignments.

## Verification
Test availability conflicts, room collisions and workload caps.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-62 — Shared solver strategy

**Phase:** PHASE 06 — SCHEDULING, ALLOCATION & VALIDATION ENGINE

## Objective
Implement deterministic ordering, constraint prioritization, bounded search/heuristics, lock preservation and cancellation/time budget.

## Deliverables
Solver behavior is explainable, bounded and repeatable for the same input.

## Verification
Benchmark representative datasets; test timeout and lock preservation.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-63 — Cross-workflow validation report

**Phase:** PHASE 06 — SCHEDULING, ALLOCATION & VALIDATION ENGINE

## Objective
Unify validation output format with severity, code, affected records, explanation and suggested remediation.

## Deliverables
All four workflow pages render the same validation model while retaining workflow-specific messages.

## Verification
Contract tests and UI rendering tests for all severity types.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-64 — Manual edit, lock and revalidation

**Phase:** PHASE 06 — SCHEDULING, ALLOCATION & VALIDATION ENGINE

## Objective
Allow users to edit assignments, lock selected entities/slots, rerun validation and regenerate only where safe.

## Deliverables
Manual edits are preserved according to lock rules and invalid changes are clearly flagged.

## Verification
Test edit-lock-regenerate-revalidate sequence in each workflow.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-65 — CBCS workflow end-to-end

**Phase:** PHASE 07 — WORKFLOW COMPLETION & USER EXPERIENCE

## Objective
Connect create workspace, import/manual entry, constraints, generate, validate, edit, save and export for CBCS.

## Deliverables
A user can complete the full CBCS journey without developer intervention.

## Verification
End-to-end browser test using synthetic dataset.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-66 — Exam seating workflow end-to-end

**Phase:** PHASE 07 — WORKFLOW COMPLETION & USER EXPERIENCE

## Objective
Connect candidate/room input, seat map, separation rules, allocation, validation, edits, save and export.

## Deliverables
A user can complete an exam seating plan and identify unseated candidates.

## Verification
End-to-end test including blocked seats and room capacity.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-67 — Student arrangement workflow end-to-end

**Phase:** PHASE 07 — WORKFLOW COMPLETION & USER EXPERIENCE

## Objective
Connect student input, grouping constraints, group visualization, manual move/lock, validation and export.

## Deliverables
A user can create, inspect and adjust groups with no duplicate/missing students.

## Verification
End-to-end test with locked group members and group-size constraints.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-68 — Teacher schedule workflow end-to-end

**Phase:** PHASE 07 — WORKFLOW COMPLETION & USER EXPERIENCE

## Objective
Connect teacher/class/room availability, generation, timetable view, conflict panel, edits and export.

## Deliverables
A user can create and correct a teacher timetable.

## Verification
End-to-end test with teacher and room conflicts.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-69 — Unified result canvas

**Phase:** PHASE 07 — WORKFLOW COMPLETION & USER EXPERIENCE

## Objective
Build appropriate result visualizations: timetable grid, seat map, group columns and teacher schedule grid using shared interaction patterns.

## Deliverables
Each workflow has a readable, responsive result canvas with clear empty/error states.

## Verification
Visual review at desktop/mobile and interaction tests.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-70 — Undo, redo and change history

**Phase:** PHASE 07 — WORKFLOW COMPLETION & USER EXPERIENCE

## Objective
Add undo/redo for supported manual edits and a readable change history for generation and user changes.

## Deliverables
Users can recover from accidental edits without corrupting saved state.

## Verification
Test multi-step undo/redo, save/reload and history ordering.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-71 — Print and export experience

**Phase:** PHASE 07 — WORKFLOW COMPLETION & USER EXPERIENCE

## Objective
Add export preview, workflow-specific CSV columns, print stylesheet and clear export version/date metadata.

## Deliverables
Printed/exported plans are readable and match the current workspace version.

## Verification
Compare export against canvas and verify printed page breaks.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-72 — Authentication decision and implementation

**Phase:** PHASE 08 — SECURITY, PRIVACY & RELIABILITY

## Objective
For a public multi-user release, add supported authentication and protected routes; for hackathon demo, use clearly labelled demo mode and avoid pretending it is secure multi-tenant production.

## Deliverables
Access model is explicit; protected data is not exposed through public endpoints.

## Verification
Test unauthenticated and authenticated route access if auth exists.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-73 — Authorization and ownership checks

**Phase:** PHASE 08 — SECURITY, PRIVACY & RELIABILITY

## Objective
Enforce ownership and role checks on every workspace/data API, not only in the UI.

## Deliverables
Users cannot read or modify another user's workspaces.

## Verification
API tests for owner, non-owner and missing identity.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-74 — Input and file security

**Phase:** PHASE 08 — SECURITY, PRIVACY & RELIABILITY

## Objective
Validate MIME/type, extension, size, row count, content and parser limits; reject dangerous or malformed files.

## Deliverables
Uploads cannot trigger unbounded memory/CPU use or unsafe rendering.

## Verification
Fuzz malformed CSV/document inputs and verify safe errors.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-75 — Secrets and dependency security

**Phase:** PHASE 08 — SECURITY, PRIVACY & RELIABILITY

## Objective
Keep secrets server-side, audit dependencies, remove unused packages and configure safe security headers where appropriate.

## Deliverables
No secrets or unnecessary vulnerable dependencies are knowingly shipped.

## Verification
Secret scan, dependency audit and header review.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-76 — Privacy and data retention

**Phase:** PHASE 08 — SECURITY, PRIVACY & RELIABILITY

## Objective
Document what data is collected, sent to AI, stored, exported and deleted; use synthetic data in demos.

## Deliverables
Users receive clear data-handling information and deletion behavior is defined.

## Verification
Review data flows and verify delete behavior across persistence layers.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-77 — Observability and audit events

**Phase:** PHASE 08 — SECURITY, PRIVACY & RELIABILITY

## Objective
Add structured server logs, request IDs, generation duration, safe error tracking and key audit events without logging sensitive student records.

## Deliverables
Failures can be diagnosed without exposing private data.

## Verification
Trigger errors and confirm logs are useful and appropriately redacted.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-78 — Performance and resilience

**Phase:** PHASE 08 — SECURITY, PRIVACY & RELIABILITY

## Objective
Set practical limits for upload size, dataset size, generation time and client rendering; add cancellation and graceful timeout handling.

## Deliverables
App remains responsive for agreed demo dataset sizes and degrades safely beyond limits.

## Verification
Measure load/generation times on representative fixtures; test timeout.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-79 — Backup and recovery strategy

**Phase:** PHASE 08 — SECURITY, PRIVACY & RELIABILITY

## Objective
Document database backup/export and recovery approach appropriate to the selected provider; ensure demo data can be reseeded.

## Deliverables
Recovery steps are documented and have been rehearsed where infrastructure permits.

## Verification
Perform a restore/reseed exercise in a non-production environment.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-80 — Unit test coverage for domain rules

**Phase:** PHASE 09 — TESTING, RELEASE & OPERATIONS

## Objective
Add unit tests for schemas, time utilities, collision detection, constraint evaluation and solver helpers.

## Deliverables
Critical domain rules have positive, negative and boundary tests.

## Verification
Run unit suite and review uncovered critical branches.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-81 — Backend integration tests

**Phase:** PHASE 09 — TESTING, RELEASE & OPERATIONS

## Objective
Test route handlers and service/repository interactions with mocked external providers and isolated test persistence.

## Deliverables
Core API flows work independently of live AI services.

## Verification
Run integration suite with AI disabled and persistence test adapter.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-82 — Frontend component and interaction tests

**Phase:** PHASE 09 — TESTING, RELEASE & OPERATIONS

## Objective
Test forms, navigation, state transitions, workspace controls, result views and error handling.

## Deliverables
Critical UI behavior is protected against regressions.

## Verification
Run component suite and inspect failures.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-83 — End-to-end browser suite

**Phase:** PHASE 09 — TESTING, RELEASE & OPERATIONS

## Objective
Automate smoke journeys for all four workflows from entry to export using synthetic fixtures.

## Deliverables
All four workflows pass a repeatable browser-based happy path and key negative paths.

## Verification
Run Playwright or equivalent suite in clean browser session.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-84 — Cross-browser and responsive QA

**Phase:** PHASE 09 — TESTING, RELEASE & OPERATIONS

## Objective
Review supported desktop/mobile browsers, viewport sizes, keyboard interaction and visual regressions.

## Deliverables
No critical overflow, navigation breakage or unusable controls remain.

## Verification
Complete documented viewport/browser checklist.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-85 — Build, lint and typecheck gate

**Phase:** PHASE 09 — TESTING, RELEASE & OPERATIONS

## Objective
Create a single CI quality gate for install, lint, typecheck, unit/integration tests and production build.

## Deliverables
A failing quality gate blocks release readiness.

## Verification
Run pipeline on clean branch and verify intentional failure is caught.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-86 — Deployment configuration

**Phase:** PHASE 09 — TESTING, RELEASE & OPERATIONS

## Objective
Prepare deployment configuration, environment variables, database migrations, build settings and health checks for chosen host.

## Deliverables
Deployment can be performed reproducibly, but is not executed without user approval.

## Verification
Validate production build and deployment checklist without publishing.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-87 — Release candidate review

**Phase:** PHASE 09 — TESTING, RELEASE & OPERATIONS

## Objective
Run all four demo journeys, review risks, verify no debug secrets, confirm limitations and freeze the release candidate.

## Deliverables
A release checklist records pass/fail, known issues and remaining risks.

## Verification
Perform full release rehearsal and capture evidence.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-88 — Demo script and presentation assets

**Phase:** PHASE 09 — TESTING, RELEASE & OPERATIONS

## Objective
Prepare a 4–5 minute demo narrative, synthetic dataset, fallback recording/screenshots if needed and honest feature/limitation statements.

## Deliverables
Demo demonstrates all four workflows and does not claim unsupported AI accuracy or optimization.

## Verification
Rehearse timed demo with AI/network unavailable fallback.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-89 — User documentation and handover

**Phase:** PHASE 09 — TESTING, RELEASE & OPERATIONS

## Objective
Write setup guide, environment guide, workflow user guide, API reference, database notes, troubleshooting and known limitations.

## Deliverables
A new developer can run the app and a demo user can complete each workflow.

## Verification
Follow docs from a clean checkout and record missing steps.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.

---

# CP-90 — Final approval, Git and deployment gate

**Phase:** PHASE 09 — TESTING, RELEASE & OPERATIONS

## Objective
Present test evidence, changed files, risks and proposed commit/deployment plan; request explicit approval separately for commit, push and deploy.

## Deliverables
No external Git or hosting action occurs without explicit user approval.

## Verification
Verify Git status and obtain separate approval before each external action.

## Stop condition
Complete only this checkpoint, report evidence, and wait for approval.
