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
