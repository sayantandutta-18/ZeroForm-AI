# Product Requirements Document — ZeroForm AI

## 1. Product vision
Replace fragmented, click-heavy academic ERP workflows and spreadsheets with an adaptive workspace in which users can scan documents, speak constraints, manipulate visual cards and receive deterministic validation.

## 2. Problem
The ideation deck identifies that students, faculty and examination cells spend substantial time navigating many ERP forms and spreadsheets for routine planning. The proposed product reduces repetitive data entry and manual checking. The “40+ clicks/forms” statement is a problem hypothesis from the pitch deck and should be validated with pilot institutions before being used as a measured market fact.

## 3. Target users and roles
| Role | Main needs | Permissions |
|---|---|---|
| Institution Owner | Configure institution, invite admins, view audit and usage | Institution-wide administration |
| Institution Admin | Manage terms, departments, rooms, courses, faculty and users | Institution-scoped configuration |
| Faculty | Submit availability/workload, review assigned schedules | Own profile and permitted schedules |
| Exam Cell Operator | Import candidates, configure rooms/seats, generate and publish seating | Exam workflows |
| Academic Coordinator | Configure course catalogues, credits and timetable constraints | Course-planning workflows |
| Student | View own published schedule/team/seat information where enabled | Read-only personal records |
| Reviewer/Approver | Review draft plans and approve publication | Approval actions only |

All roles are scoped to an institution. A user may have multiple role assignments. Never rely on client-side role checks; the API enforces permissions.

## 4. Core workflows
### WF-01 CBCS Course Planner
1. User selects academic term and uploads course catalogue PDF/CSV or scans a note.
2. System extracts course candidates and shows source-linked review cards.
3. User confirms course names, codes, credits, slots and availability.
4. User speaks or types constraints such as “20 credits” and “no 8 AM labs”.
5. Parser converts the instruction into a typed constraint proposal.
6. User confirms ambiguous or high-impact constraints.
7. Solver creates a draft weekly timetable.
8. User drags cards to adjust; every change triggers validation.
9. User locks selected placements, re-runs validation and exports PDF/ICS.
10. Authorized approver publishes the plan.

### WF-02 Student Arrangement (Projects & Jobs)
1. Operator uploads a roster CSV.
2. Extraction/normalization maps columns to student identity, skills and approved attributes.
3. User reviews invalid or duplicate records.
4. User specifies team size, skill coverage and permitted diversity constraints.
5. Solver proposes balanced teams and explains unmet constraints.
6. Operator drags students between team pods.
7. Solver validates team sizes, duplicate membership and hard constraints.
8. User approves and exports team lists.

**Sensitive attribute rule:** gender-based grouping appears in the ideation example. Do not infer gender from names, photographs or AI. Collect/use sensitive attributes only when the institution has a documented lawful purpose, appropriate notice/consent or other valid legal basis, access restrictions and retention policy. Default team balancing should use skills and other non-sensitive criteria. Provide a neutral alternative and human review.

### WF-03 Exam Seating Arrangement
1. Operator imports admit list and room/bench layout.
2. User confirms candidate IDs, exam/session, room capacity, unusable seats and department/subject groupings.
3. User defines seating rules (e.g. alternate cohorts) as explicit constraints.
4. Solver allocates candidates to valid seats.
5. Operator can block/unblock seats and drag candidates.
6. Every edit is revalidated for capacity, duplicate candidates and seat conflicts.
7. Authorized user approves and publishes; PDF export is available.

### WF-04 Teacher Class Schedule
1. Admin imports faculty workload and teaching requirements.
2. Faculty availability and maximum consecutive classes are reviewed.
3. User adds constraints such as “Professor X available Monday/Wednesday”.
4. Solver generates a draft schedule.
5. User drags lecture blocks and sees conflicts immediately.
6. Authorized coordinator approves and publishes the timetable.

## 5. Functional requirements
| ID | Requirement | Priority |
|---|---|---|
| FR-001 | Institution-scoped accounts, roles and invitations | P0 |
| FR-002 | Create and manage academic terms and workflow projects | P0 |
| FR-003 | Upload PDF, CSV and image inputs with validation | P0 |
| FR-004 | Extract structured records using AI with schema validation | P0 |
| FR-005 | Review/correct extracted records before use | P0 |
| FR-006 | Accept typed constraints and browser speech input where supported | P0 |
| FR-007 | Convert natural language into typed constraint proposals | P0 |
| FR-008 | Deterministic validation and conflict explanations | P0 |
| FR-009 | Drag, move, lock and undo canvas placements | P0 |
| FR-010 | Persist drafts, versions and validation reports | P0 |
| FR-011 | PDF export for all four workflows | P0 |
| FR-012 | ICS export for timetable workflows | P1 |
| FR-013 | Approval and publication workflow | P1 |
| FR-014 | Audit history for critical actions | P0 |
| FR-015 | Offline demo/read-only fallback for hackathon | P1; not a substitute for durable production sync |
| FR-016 | Analytics and institution-level usage reports | P2 |

## 6. Non-functional requirements
- **Correctness:** solver hard constraints are deterministic and covered by property-based tests.
- **Security:** tenant isolation, least privilege, secure upload handling, encrypted transport and secrets management.
- **Reliability:** no silent loss of edits; autosave with visible save status and version conflict handling.
- **Performance targets (proposed):** normal API reads p95 under 500 ms; interactive local canvas feedback under 100 ms; solver target under 5 seconds for agreed pilot dataset sizes. These are targets, not verified results.
- **Accessibility:** WCAG 2.2 AA target for key user journeys; keyboard alternatives to drag operations.
- **Compatibility:** current and previous major versions of Chrome, Edge, Firefox and Safari, subject to test matrix.
- **Maintainability:** modular monolith first; clear boundaries between ingestion, constraints, solver and workflow modules.

## 7. MVP scope
MVP should prove one complete end-to-end workflow reliably, then reuse the platform primitives for the remaining modules. For a 12-hour hackathon demo, implement a representative vertical slice: one upload, one voice/text constraint, one solver, one draggable canvas, one validation report and one export. The production MVP includes institution auth, audit, persistence, review and security hardening.

## 8. Out of scope until separately approved
- Automatic ERP integrations or scraping institutional portals.
- Fully autonomous publication without human approval.
- AI-inferred sensitive attributes.
- Native mobile applications.
- Microservices/Kubernetes before scale evidence.
- Payments/subscriptions unless a business model requires them.

## 9. Success metrics
- Median time to produce a valid plan versus current institutional baseline.
- Percentage of extracted fields accepted without correction.
- Percentage of generated plans satisfying all configured hard constraints.
- Number and severity of post-publication corrections.
- User completion rate per workflow.
- Upload-to-first-review time and solver duration.
- Accessibility task completion and support issue rate.

## 10. Acceptance principle
A generated plan is “valid” only if the solver reports all hard constraints satisfied for the exact plan version. Soft preferences may remain unmet but must be shown in a ranked explanation. No claim of “zero clashes” is allowed for untested constraint categories.
