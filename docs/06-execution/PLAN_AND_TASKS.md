# Implementation Roadmap and Checkpoints

Use one checkpoint at a time. Each checkpoint follows **Inspect → Plan → Implement → Test → Fix → Review → Report → Stop**. Do not proceed without user approval.

| Phase | Checkpoints | Deliverable / exit condition |
|---|---|---|
| 0. Discovery | CP-00.1 requirements validation; CP-00.2 pilot workflow and constraints | Approved MVP, unresolved questions recorded |
| 1. Repository foundation | CP-01.1 inspect repo; CP-01.2 workspace/tooling; CP-01.3 CI baseline | Reproducible local setup, no source overwrite |
| 2. Design system | CP-02.1 tokens; CP-02.2 app shell; CP-02.3 responsive states/accessibility | Complete visual foundation, no dead controls |
| 3. Identity and tenancy | CP-03.1 auth; CP-03.2 institution membership; CP-03.3 RBAC tests | Secure tenant-scoped workspace |
| 4. Data foundation | CP-04.1 schema; CP-04.2 migrations; CP-04.3 seed/test data | Reviewed PostgreSQL schema and migration |
| 5. Workflow foundation | CP-05.1 project lifecycle; CP-05.2 plan versions; CP-05.3 audit events | Draft/version/approval foundations |
| 6. Import pipeline | CP-06.1 signed uploads; CP-06.2 CSV parsing; CP-06.3 PDF/image pipeline; CP-06.4 review UI | Safe, reviewable structured import |
| 7. AI integration | CP-07.1 Gemini adapter; CP-07.2 extraction schemas; CP-07.3 constraint parsing; CP-07.4 failure/fallback | AI suggestions never bypass review/validation |
| 8. Solver foundation | CP-08.1 domain model; CP-08.2 hard validators; CP-08.3 solver algorithm; CP-08.4 property tests | Deterministic verified pilot solver |
| 9. Canvas | CP-09.1 card components; CP-09.2 drag/keyboard move; CP-09.3 lock/undo; CP-09.4 optimistic concurrency | Accessible, persisted editing |
| 10. Workflow vertical slices | CP-10.1 course planner; CP-10.2 teams; CP-10.3 exam seating; CP-10.4 faculty schedule | Each module passes end-to-end acceptance |
| 11. Export and approvals | CP-11.1 PDF; CP-11.2 ICS; CP-11.3 approval/publish | Exports match approved version |
| 12. SEO and public site | CP-12.1 public pages; CP-12.2 metadata/sitemap; CP-12.3 performance/analytics | Public pages indexable; private routes noindex |
| 13. Hardening | CP-13.1 security review; CP-13.2 load tests; CP-13.3 accessibility; CP-13.4 backup/restore | Release gates pass |
| 14. Release | CP-14.1 staging UAT; CP-14.2 release review; CP-14.3 deploy approval; CP-14.4 smoke test | Explicit deployment approval and verified release |

## Checkpoint report template
- ID and name:
- Status: PASS / BLOCKED / NEEDS REVIEW
- Scope and docs reviewed:
- Files inspected/changed:
- Implementation summary:
- Commands executed:
- Actual test results:
- Security/performance considerations:
- Known issues and assumptions:
- Next checkpoint:
- Permission required:

## Git and deployment gate
Before commit/push, show branch, remote, exact diff, pre-existing changes, secret scan, test results and proposed commit message; ask for explicit approval. Deployment requires separate approval after showing environment, commit, build/tests, variable names, database readiness, known defects and rollback plan. Never deploy automatically.
