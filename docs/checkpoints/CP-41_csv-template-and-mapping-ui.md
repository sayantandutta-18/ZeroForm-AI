# CP-41 — CSV template and mapping UI

**Phase:** PHASE 05 — INPUT, IMPORT & AI CAPABILITIES

## Objective
Provide downloadable templates, column mapping, preview, duplicate detection and correction before import.

## Implementation boundaries
- Inspect the current repository and reuse working components before creating replacements.
- Implement only the scope of this checkpoint.
- Follow the approved ZeroForm AI architecture and shared contracts.
- Keep secrets server-side and use synthetic data.
- Do not commit, push or deploy.

## Deliverables
Users can map unfamiliar CSV headers to required fields before committing import.

## Acceptance criteria
- The implementation matches the objective and the deliverable is demonstrable.
- Existing workflows and routes continue to work.
- Types, validation and error states are explicit; no silent data loss.
- Documentation is updated if this checkpoint changes a contract or operational behavior.

## Verification
Test alternate headers, missing columns and duplicate rows.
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
