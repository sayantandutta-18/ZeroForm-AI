# AGENTS.md — ZeroForm AI Coding Rules

You are working on ZeroForm AI, a multimodal campus operations workspace. Read the complete relevant documentation before changing code.

## Source of truth
Approved PRD, UI/UX, architecture, API, database, security and task documents are authoritative. If requirements conflict, stop and report the conflict; do not silently choose.

## Mandatory workflow
1. Inspect repository, Git status and existing implementation.
2. Read the relevant checkpoint and dependencies.
3. Propose a small file-scoped plan.
4. Wait for approval before implementation.
5. Implement only the approved checkpoint.
6. Run relevant tests, lint, type-check and build.
7. Fix regressions introduced by the change.
8. Report actual commands and outputs.
9. Stop and wait for next approval.

## Engineering rules
- Preserve existing working code and user changes.
- Do not rebuild the repository unnecessarily.
- TypeScript strict mode; avoid `any` without a documented reason.
- Validate all untrusted input at API boundaries.
- Enforce tenant authorization in backend services/guards.
- AI output is untrusted; validate schemas and require confirmation for consequential constraints.
- Solver is deterministic and independently tested; AI cannot mark a plan valid.
- Use database constraints and transactions for integrity.
- Never store secrets in source code, logs, screenshots or docs.
- No fake API responses, fake success states, placeholder buttons or fabricated test results.
- Every button must have a real action or be visibly disabled with explanation.
- Include loading, empty, error, success and permission-denied states.
- Provide keyboard alternatives for drag-and-drop.
- Keep public SEO routes separate from private noindex workspace routes.
- Update documentation when an approved behavior changes.

## Forbidden without explicit approval
- Dependency/framework/database replacement.
- Destructive migrations or production data changes.
- Git commit/push.
- Production deployment.
- Sending real documents to a third-party AI provider.
- Enabling sensitive-attribute processing.
- Adding payment, analytics or other third-party services not approved.

## Completion
A checkpoint is complete only when acceptance criteria and relevant tests pass. “Page renders” is not sufficient evidence. If a test cannot be run, state that clearly and mark the checkpoint NEEDS REVIEW or BLOCKED.
