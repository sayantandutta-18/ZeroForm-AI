# User Journeys, Rules and Acceptance Criteria

## Shared workflow states
`DRAFT → IMPORTING → NEEDS_REVIEW → READY_TO_SOLVE → SOLVING → GENERATED → EDITING → VALIDATED → PENDING_APPROVAL → PUBLISHED → ARCHIVED`

Failure states: `IMPORT_FAILED`, `SOLVER_FAILED`, `VALIDATION_FAILED`. A failed job must preserve the input and provide a retry path. A published plan is immutable; edits create a new version.

## Shared acceptance criteria
- Every uploaded file belongs to one institution and one workflow project.
- The UI displays upload progress, validation status and actionable errors.
- AI extraction returns typed structured data plus confidence/source references where available.
- Users can edit extracted data before solver execution.
- A solver result includes plan version, hard-constraint outcomes, soft-constraint score and human-readable explanations.
- Dragging a card changes a draft, never directly changes a published plan.
- Undo/redo and autosave status are visible.
- Exported files correspond to the selected validated plan version.
- User-facing errors do not expose stack traces, tokens or internal prompts.

## Module-specific hard rules
### Course planner
- Credits must be integers/decimals within institution-defined bounds.
- No duplicate course enrollment in the same plan unless explicitly allowed.
- Time-slot overlap is forbidden for the same student/group/resource.
- Room capacity and required room capabilities must be respected.
- Locked placements are immutable to the solver unless the user unlocks them.

### Student teams
- Each student appears in at most one team per arrangement.
- Team size is within configured min/max and final team-size policy.
- Skill coverage is measured from confirmed roster data, not inferred by the model.
- Sensitive-attribute constraints are disabled by default and require institution-level policy approval.
- The UI explains when constraints are mutually incompatible.

### Exam seating
- Every candidate appears exactly once or is explicitly excluded with a reason.
- Every assigned seat is unique and not blocked.
- Room/bench capacity is never exceeded.
- Configured separation/alternation rules are checked against actual candidate attributes.
- Manual moves re-run all applicable checks.

### Faculty timetable
- Faculty availability and maximum consecutive-class constraints are enforced.
- No instructor, class group or room has overlapping assignments.
- Workload minimum/maximum is checked against approved policy.
- Exceptions require a reason and authorized approval.

## Human approval
AI extraction and solver generation create drafts. Publication requires an authorized human. High-impact constraint interpretation must be confirmed before solving. The system must show the exact constraints used to generate a plan.
