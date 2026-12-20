# CP-25 — Relational schema and migrations

**Phase:** PHASE 03 — DATABASE & DATA CONTRACTS

## Objective
Design tables for workspaces, workspace versions, datasets, constraints, generated results and validation reports. Use JSONB for versioned workflow payloads where appropriate.

## Implementation boundaries
- Inspect the current repository and reuse working components before creating replacements.
- Implement only the scope of this checkpoint.
- Follow the approved ZeroForm AI architecture and shared contracts.
- Keep secrets server-side and use synthetic data.
- Do not commit, push or deploy.

## Deliverables
Schema supports workspace ownership, workflow type, timestamps and version history without over-normalizing hackathon data.

## Acceptance criteria
- The implementation matches the objective and the deliverable is demonstrable.
- Existing workflows and routes continue to work.
- Types, validation and error states are explicit; no silent data loss.
- Documentation is updated if this checkpoint changes a contract or operational behavior.

## Verification
Apply migrations to a clean database and verify constraints/indexes.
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
