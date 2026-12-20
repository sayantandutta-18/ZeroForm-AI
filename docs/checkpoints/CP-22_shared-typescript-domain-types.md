# CP-22 — Shared TypeScript domain types

**Phase:** PHASE 03 — DATABASE & DATA CONTRACTS

## Objective
Define canonical shared types for workspace envelope, workflow payloads, constraints, assignments, validation findings and generation metadata.

## Implementation boundaries
- Inspect the current repository and reuse working components before creating replacements.
- Implement only the scope of this checkpoint.
- Follow the approved ZeroForm AI architecture and shared contracts.
- Keep secrets server-side and use synthetic data.
- Do not commit, push or deploy.

## Deliverables
Frontend and backend share versioned types without unsafe `any` shortcuts.

## Acceptance criteria
- The implementation matches the objective and the deliverable is demonstrable.
- Existing workflows and routes continue to work.
- Types, validation and error states are explicit; no silent data loss.
- Documentation is updated if this checkpoint changes a contract or operational behavior.

## Verification
Run typecheck and compile-time contract tests.
- Run the relevant lint, typecheck, test and build commands available in the repository.
- If the checkpoint changes UI, inspect it in a local browser at mobile and desktop widths.
- Report any test that could not be run and why.

## Required completion report
1. Status: Complete / Blocked / Partial.
2. Files created or changed.
3. Implementation summary.
4. Commands and tests run, with results.
5. Browser review evidence (if UI changed).
6. Known limitations and risks.
7. Exact next checkpoint proposed.

**Stop after this checkpoint and request approval before continuing.**
