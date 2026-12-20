# Testing and Release Quality Strategy

## Test pyramid
| Level | Tools | Coverage |
|---|---|---|
| Unit | Vitest/Jest | Constraint parsing validators, solver rules, authorization policies, utilities |
| Component | React Testing Library | Canvas cards, keyboard moves, import review, loading/error states |
| API integration | Supertest + test PostgreSQL | DTO validation, tenant scope, transactions, permissions |
| Contract | OpenAPI/schema validation | Frontend/API compatibility |
| E2E | Playwright | Complete workflows in Chromium, Firefox and WebKit where supported |
| Performance | k6 or equivalent | API load, solver jobs, queue throughput |
| Security | SAST, dependency scan, DAST, manual tests | OWASP risks and tenant isolation |
| Accessibility | axe + manual keyboard/screen-reader tests | WCAG 2.2 AA target |

## Critical test scenarios
- Tenant A cannot read/update Tenant B data by changing IDs.
- A user without publish permission cannot publish through direct API call.
- Invalid, oversized, renamed or malformed files are rejected safely.
- AI response with missing/extra/wrong-typed fields is rejected or sent for review.
- A document containing prompt-injection text cannot alter system behavior or trigger actions.
- Duplicate student/candidate records are detected.
- A candidate cannot occupy two seats in one exam plan.
- A seat cannot be assigned twice.
- Faculty/room/group time overlaps are rejected.
- A locked placement is preserved.
- Conflicting hard constraints produce an infeasible result with explanation.
- A stale plan version receives 409 and does not overwrite newer work.
- Publish is blocked if validation report is missing, stale or failed.
- Export reflects the exact approved version.
- Keyboard-only user can move a card and complete core tasks.
- Browser without speech support can complete all workflows using text.

## Solver testing
Use property-based and randomized tests:
- Every assignment references a valid entity and resource.
- Hard constraints remain true after every accepted move.
- Repeated identical input + solver version produces deterministic output where algorithm design promises determinism.
- Infeasible constraint sets never return `VALIDATED`.
- Independent validator agrees with solver's final hard-constraint result.
- Regression fixtures represent each module and edge case.

## Proposed quality gates
- Lint, type-check and production build pass.
- All critical unit/integration/E2E tests pass.
- No unresolved critical/high security finding without documented exception.
- No cross-tenant authorization failures.
- Migrations reviewed and tested against staging snapshot.
- Accessibility checks and keyboard tests pass for critical flows.
- Load test meets agreed pilot target.
- Backup restore and rollback are rehearsed.
- Release notes and known limitations are documented.

Coverage percentages are not a substitute for behavior tests. Set coverage thresholds after baseline; prioritize domain logic and security boundaries.
