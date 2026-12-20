/**
 * Canonical constraint taxonomy, rule catalogue, priority model, validation code
 * registry, human-readable explanation formatter, and pure deterministic rule engine (CP-51).
 *
 * Pure module: no UI, database, network, clock, or randomness dependencies.
 * Reuses canonical domain contracts from `@/types`.
 */

import type {
  ConstraintRule,
  ConstraintSeverity,
  IsoTimestamp,
  Uuid,
  ValidationFinding,
  ValidationReport,
  ValidationSeverity,
  WorkflowKind,
} from "@/types";

/* -------------------------------------------------------------------------- */
/* Version Constants                                                          */
/* -------------------------------------------------------------------------- */

export const SOLVER_VERSION = "0.1.0" as const;
export const VALIDATOR_VERSION = "0.1.0" as const;

export const MAX_SOFT_SCORE = 10000;
export const DEFAULT_SOFT_SCORE_BASELINE = 1000;

/* -------------------------------------------------------------------------- */
/* Taxonomy Types                                                             */
/* -------------------------------------------------------------------------- */

export const CONSTRAINT_PRIORITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;
export type ConstraintPriority = (typeof CONSTRAINT_PRIORITIES)[number];

export const CONSTRAINT_PRIORITY_RANK: Readonly<Record<ConstraintPriority, number>> = {
  CRITICAL: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

export type ConstraintScope = "shared" | WorkflowKind;

export const CONSTRAINT_CATEGORIES = [
  "capacity",
  "conflict",
  "availability",
  "credit_policy",
  "separation",
  "accessibility",
  "grouping",
  "skill_coverage",
  "workload",
  "lock",
  "integrity",
  "preference",
] as const;
export type ConstraintCategory = (typeof CONSTRAINT_CATEGORIES)[number];

export interface RuleDefinition {
  readonly code: string;
  readonly scope: ConstraintScope;
  readonly category: ConstraintCategory;
  readonly severity: ConstraintSeverity;
  readonly priority: ConstraintPriority;
  readonly defaultWeight: number;
  readonly label: string;
  readonly description: string;
  readonly explanationTemplate: string;
  readonly suggestedAction: string;
  readonly testCaseId: string;
  readonly parameterKeys: readonly string[];
}

export interface CatalogueIntegrityIssue {
  readonly type:
    | "duplicate_code"
    | "duplicate_test_case_id"
    | "invalid_weight"
    | "empty_field"
    | "scope_prefix_mismatch";
  readonly ruleCode: string;
  readonly message: string;
}

export interface CatalogueIntegrityReport {
  readonly isValid: boolean;
  readonly ruleCount: number;
  readonly hardRuleCount: number;
  readonly softRuleCount: number;
  readonly issues: readonly CatalogueIntegrityIssue[];
}

export interface SkippedConstraint {
  readonly constraintId: Uuid;
  readonly ruleCode: string;
  readonly reason: "disabled" | "unconfirmed" | "rejected" | "out_of_scope";
}

export interface RuleFindingDraft {
  readonly ruleCode: string;
  readonly severity?: ValidationSeverity;
  readonly entityRefs: readonly Uuid[];
  readonly message: string;
  readonly explanation: string;
  readonly suggestedAction?: string;
  readonly penalty?: number;
}

export type RuleEvaluator<TContext> = (
  context: TContext,
  rule: ConstraintRule | undefined,
  definition: RuleDefinition
) => readonly RuleFindingDraft[];

export interface RuleEvaluationContext<TContext> {
  readonly workspaceId: Uuid;
  readonly versionNumber: number;
  readonly workflowKind: WorkflowKind;
  readonly rules: readonly ConstraintRule[];
  readonly data: TContext;
  readonly validatedAt: IsoTimestamp;
  readonly baselineSoftScore?: number;
}

export interface RuleEngineOutcome {
  readonly findings: readonly ValidationFinding[];
  readonly hardViolationCount: number;
  readonly softWarningCount: number;
  readonly softScore: number;
  readonly isValid: boolean;
  readonly constraintSetHash: string;
  readonly skippedConstraints: readonly SkippedConstraint[];
  readonly evaluatedRuleCodes: readonly string[];
  readonly report: ValidationReport;
}

/* -------------------------------------------------------------------------- */
/* Canonical Rule Catalogue (Shared + 4 Workflows)                            */
/* -------------------------------------------------------------------------- */

export const CONSTRAINT_RULE_CATALOGUE: readonly RuleDefinition[] = [
  /* ---- Shared System Rules (SYS_*) ---- */
  {
    code: "SYS_LOCKED_ASSIGNMENT",
    scope: "shared",
    category: "lock",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "Preserve locked assignment",
    description: "Locked assignments must not be moved, dropped, or reassigned during generation.",
    explanationTemplate:
      "Assignment {assignmentId} is locked and cannot be reassigned or removed by the solver.",
    suggestedAction: "Unlock the assignment before regenerating or adjust conflicting rules.",
    testCaseId: "CP51-SYS-001",
    parameterKeys: ["assignmentId"],
  },
  {
    code: "SYS_ROOM_CAPACITY",
    scope: "shared",
    category: "capacity",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "Room capacity limit",
    description: "Assigned group or class size must not exceed the target room capacity.",
    explanationTemplate:
      "Room {roomCode} has capacity {capacity}, which is smaller than required size {required}.",
    suggestedAction: "Select a larger room or reduce the assigned group size.",
    testCaseId: "CP51-SYS-002",
    parameterKeys: ["roomId", "roomCode", "capacity", "required"],
  },
  {
    code: "SYS_ROOM_CAPABILITY",
    scope: "shared",
    category: "capacity",
    severity: "hard",
    priority: "HIGH",
    defaultWeight: 0,
    label: "Required room capabilities",
    description: "Assigned room must provide all required capabilities (e.g., lab, projector).",
    explanationTemplate:
      "Room {roomCode} is missing required capability {missingCapability} for {entityLabel}.",
    suggestedAction: "Assign a room equipped with the required capabilities.",
    testCaseId: "CP51-SYS-003",
    parameterKeys: ["roomId", "roomCode", "missingCapability", "entityLabel"],
  },
  {
    code: "SYS_ROOM_TIME_OVERLAP",
    scope: "shared",
    category: "conflict",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "No room double-booking",
    description: "Two assignments cannot occupy the same room during overlapping time slots.",
    explanationTemplate: "Room {roomCode} is double-booked during overlapping slot {slotLabel}.",
    suggestedAction: "Move one of the conflicting assignments to another room or time slot.",
    testCaseId: "CP51-SYS-004",
    parameterKeys: ["roomId", "roomCode", "slotLabel"],
  },
  {
    code: "SYS_INPUT_COMPLETENESS",
    scope: "shared",
    category: "integrity",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "Input completeness",
    description: "Required entities, rooms, or time slots must be present before solving.",
    explanationTemplate: "Input dataset is missing required data: {missingField}.",
    suggestedAction: "Add the missing records to the input dataset and re-run validation.",
    testCaseId: "CP51-SYS-005",
    parameterKeys: ["missingField"],
  },
  {
    code: "SYS_UNKNOWN_RULE_CODE",
    scope: "shared",
    category: "integrity",
    severity: "hard",
    priority: "HIGH",
    defaultWeight: 0,
    label: "Recognized constraint rule code",
    description:
      "All enabled, confirmed constraint rules must reference a registered rule code so none are silently ignored.",
    explanationTemplate: "Constraint rule code {ruleCode} is not registered in the rule catalogue.",
    suggestedAction: "Update the rule code to a registered identifier or disable the rule.",
    testCaseId: "CP51-SYS-006",
    parameterKeys: ["ruleCode"],
  },
  {
    code: "SYS_CONTRADICTORY_CONSTRAINT",
    scope: "shared",
    category: "integrity",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "No contradictory hard constraints",
    description: "Hard constraints must not logically contradict each other.",
    explanationTemplate: "Constraint {ruleA} conflicts with constraint {ruleB}: {reason}.",
    suggestedAction: "Revise or disable one of the contradictory constraints.",
    testCaseId: "CP51-SYS-007",
    parameterKeys: ["ruleA", "ruleB", "reason"],
  },
  {
    code: "SYS_DUPLICATE_ENTITY",
    scope: "shared",
    category: "integrity",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "Unique entity identifier",
    description: "Input datasets must not contain duplicate primary entity identifiers.",
    explanationTemplate: "Duplicate entity identifier {entityId} detected for {entityType}.",
    suggestedAction: "Deduplicate the input dataset before generating a schedule.",
    testCaseId: "CP51-SYS-008",
    parameterKeys: ["entityId", "entityType"],
  },
  {
    code: "SYS_PREFERRED_ROOM",
    scope: "shared",
    category: "preference",
    severity: "soft",
    priority: "LOW",
    defaultWeight: 10,
    label: "Preferred room assignment",
    description: "Prefer assigning an entity to its requested room when hard constraints permit.",
    explanationTemplate: "{entityLabel} was not placed in preferred room {roomCode}.",
    suggestedAction: "Consider swapping rooms if the preferred room is free.",
    testCaseId: "CP51-SYS-009",
    parameterKeys: ["entityLabel", "roomCode"],
  },
  {
    code: "SYS_PREFERRED_SLOT",
    scope: "shared",
    category: "preference",
    severity: "soft",
    priority: "LOW",
    defaultWeight: 10,
    label: "Preferred time slot",
    description: "Prefer scheduling an entity in its requested time slot when feasible.",
    explanationTemplate: "{entityLabel} was not placed in preferred time slot {slotLabel}.",
    suggestedAction: "Review slot preferences if an earlier or preferred slot becomes available.",
    testCaseId: "CP51-SYS-010",
    parameterKeys: ["entityLabel", "slotLabel"],
  },

  /* ---- Workflow 1: CBCS Course Planner (CBCS_*) ---- */
  {
    code: "CBCS_CREDIT_MIN",
    scope: "course-planner",
    category: "credit_policy",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "Minimum credit bound",
    description: "Total planned credits must meet or exceed the configured minimum credit policy.",
    explanationTemplate: "Total planned credits ({planned}) is below minimum ({minimum}).",
    suggestedAction: "Add more courses or adjust the minimum credit policy.",
    testCaseId: "CP51-CBCS-001",
    parameterKeys: ["planned", "minimum"],
  },
  {
    code: "CBCS_CREDIT_MAX",
    scope: "course-planner",
    category: "credit_policy",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "Maximum credit bound",
    description: "Total planned credits must not exceed the configured maximum credit policy.",
    explanationTemplate: "Total planned credits ({planned}) exceeds maximum ({maximum}).",
    suggestedAction: "Remove excess courses or raise the maximum credit limit.",
    testCaseId: "CP51-CBCS-002",
    parameterKeys: ["planned", "maximum"],
  },
  {
    code: "CBCS_DECIMAL_CREDIT_POLICY",
    scope: "course-planner",
    category: "credit_policy",
    severity: "hard",
    priority: "HIGH",
    defaultWeight: 0,
    label: "Decimal credit policy",
    description: "Fractional course credits are permitted only when explicitly allowed by policy.",
    explanationTemplate:
      "Course {courseCode} has fractional credits ({credits}) while decimal credits are disallowed.",
    suggestedAction: "Round the course credit value or enable decimal credits in policy.",
    testCaseId: "CP51-CBCS-003",
    parameterKeys: ["courseCode", "credits"],
  },
  {
    code: "CBCS_DUPLICATE_COURSE",
    scope: "course-planner",
    category: "integrity",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "No duplicate course enrollment",
    description:
      "A course must not be placed multiple times unless allowDuplicateEnrollment is explicitly true.",
    explanationTemplate:
      "Course {courseCode} is placed {count} times without duplicate enrollment permission.",
    suggestedAction: "Remove the duplicate placement or mark the course to allow duplicates.",
    testCaseId: "CP51-CBCS-004",
    parameterKeys: ["courseCode", "count"],
  },
  {
    code: "CBCS_COURSE_UNPLACED",
    scope: "course-planner",
    category: "integrity",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "All courses placed",
    description: "Every course in the active plan must be assigned to a valid room and time slot.",
    explanationTemplate: "Course {courseCode} could not be assigned to any feasible room and slot.",
    suggestedAction: "Add compatible rooms or time slots, or relax conflicting constraints.",
    testCaseId: "CP51-CBCS-005",
    parameterKeys: ["courseCode"],
  },
  {
    code: "CBCS_COURSE_OVERLAP",
    scope: "course-planner",
    category: "conflict",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "No overlapping course placements",
    description: "Courses scheduled for the same cohort must not overlap in time.",
    explanationTemplate: "Courses {courseA} and {courseB} overlap during slot {slotLabel}.",
    suggestedAction: "Move one of the courses to a non-overlapping time slot.",
    testCaseId: "CP51-CBCS-006",
    parameterKeys: ["courseA", "courseB", "slotLabel"],
  },
  {
    code: "CBCS_BALANCED_DAY_SPREAD",
    scope: "course-planner",
    category: "preference",
    severity: "soft",
    priority: "MEDIUM",
    defaultWeight: 20,
    label: "Balanced course spread across days",
    description: "Spread scheduled courses evenly across available weekdays to avoid clustering.",
    explanationTemplate: "Day {day} has {count} courses, exceeding balanced target {target}.",
    suggestedAction: "Shift one course to a lighter day for a more balanced weekly plan.",
    testCaseId: "CP51-CBCS-007",
    parameterKeys: ["day", "count", "target"],
  },

  /* ---- Workflow 2: Exam Seating Arrangement (EXAM_*) ---- */
  {
    code: "EXAM_SEAT_UNIQUE",
    scope: "exam-seating",
    category: "conflict",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "Unique seat assignment",
    description: "Each exam seat may be assigned to at most one candidate.",
    explanationTemplate: "Seat {seatLabel} is assigned to more than one candidate.",
    suggestedAction: "Reassign the extra candidate to an empty, unblocked seat.",
    testCaseId: "CP51-EXAM-001",
    parameterKeys: ["seatLabel"],
  },
  {
    code: "EXAM_CANDIDATE_UNIQUE",
    scope: "exam-seating",
    category: "conflict",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "Unique candidate placement",
    description: "Each eligible candidate may appear in at most one seat allocation.",
    explanationTemplate: "Candidate {candidateNumber} is assigned to multiple seats.",
    suggestedAction: "Remove duplicate seat allocations for this candidate.",
    testCaseId: "CP51-EXAM-002",
    parameterKeys: ["candidateNumber"],
  },
  {
    code: "EXAM_SEAT_BLOCKED",
    scope: "exam-seating",
    category: "capacity",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "Do not assign blocked seats",
    description: "Candidates must never be assigned to seats marked as blocked or unusable.",
    explanationTemplate: "Candidate {candidateNumber} is assigned to blocked seat {seatLabel}.",
    suggestedAction: "Move the candidate to an unblocked seat.",
    testCaseId: "CP51-EXAM-003",
    parameterKeys: ["candidateNumber", "seatLabel"],
  },
  {
    code: "EXAM_ACCESSIBLE_SEAT",
    scope: "exam-seating",
    category: "accessibility",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "Accessible seating requirement",
    description: "Candidates requiring accessible seating must receive a seat marked accessible.",
    explanationTemplate:
      "Candidate {candidateNumber} requires an accessible seat, but {seatLabel} is not accessible.",
    suggestedAction: "Assign an accessible seat or mark an appropriate seat as accessible.",
    testCaseId: "CP51-EXAM-004",
    parameterKeys: ["candidateNumber", "seatLabel"],
  },
  {
    code: "EXAM_COHORT_ALTERNATION",
    scope: "exam-seating",
    category: "separation",
    severity: "hard",
    priority: "HIGH",
    defaultWeight: 0,
    label: "Cohort alternation",
    description:
      "Adjacent candidates must not belong to the same cohort when alternation is enforced.",
    explanationTemplate:
      "Adjacent seats {seatA} and {seatB} both contain candidates from cohort {cohort}.",
    suggestedAction: "Alternate cohorts across neighboring seats or increase seat spacing.",
    testCaseId: "CP51-EXAM-005",
    parameterKeys: ["seatA", "seatB", "cohort"],
  },
  {
    code: "EXAM_COURSE_SEPARATION",
    scope: "exam-seating",
    category: "separation",
    severity: "hard",
    priority: "HIGH",
    defaultWeight: 0,
    label: "Course separation",
    description: "Adjacent candidates must not take the same course when separation is enforced.",
    explanationTemplate:
      "Adjacent seats {seatA} and {seatB} both contain candidates sitting for {courseCode}.",
    suggestedAction: "Separate same-course candidates across non-adjacent seats or rooms.",
    testCaseId: "CP51-EXAM-006",
    parameterKeys: ["seatA", "seatB", "courseCode"],
  },
  {
    code: "EXAM_MIN_SEAT_GAP",
    scope: "exam-seating",
    category: "separation",
    severity: "hard",
    priority: "HIGH",
    defaultWeight: 0,
    label: "Minimum seat gap",
    description: "Occupied seats in the same row must respect the configured minimum seat gap.",
    explanationTemplate:
      "Seats {seatA} and {seatB} violate the minimum seat gap policy of {minimumGap}.",
    suggestedAction: "Leave more empty seats between occupied positions or add rooms.",
    testCaseId: "CP51-EXAM-007",
    parameterKeys: ["seatA", "seatB", "minimumGap"],
  },
  {
    code: "EXAM_CANDIDATE_UNSEATED",
    scope: "exam-seating",
    category: "integrity",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "All eligible candidates seated",
    description: "Every non-excluded exam candidate must be assigned a valid seat.",
    explanationTemplate: "Candidate {candidateNumber} could not be assigned a valid seat.",
    suggestedAction: "Add exam room capacity or relax seat gap/separation constraints.",
    testCaseId: "CP51-EXAM-008",
    parameterKeys: ["candidateNumber"],
  },
  {
    code: "EXAM_ROOM_CAPACITY_EXCEEDED",
    scope: "exam-seating",
    category: "capacity",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "Exam room seat capacity",
    description: "Total allocated candidates in an exam room must not exceed usable seats.",
    explanationTemplate:
      "Room {roomCode} has {allocated} candidates allocated across only {usableSeats} usable seats.",
    suggestedAction: "Reallocate overflow candidates to another exam room.",
    testCaseId: "CP51-EXAM-009",
    parameterKeys: ["roomCode", "allocated", "usableSeats"],
  },
  {
    code: "EXAM_ROOM_UTILIZATION_BALANCE",
    scope: "exam-seating",
    category: "preference",
    severity: "soft",
    priority: "LOW",
    defaultWeight: 15,
    label: "Balanced room utilization",
    description: "Prefer distributing candidates evenly across available exam rooms.",
    explanationTemplate:
      "Room {roomCode} utilization ({utilization}%) diverges from the balanced average ({average}%).",
    suggestedAction: "Move candidates from heavily loaded rooms to lighter rooms.",
    testCaseId: "CP51-EXAM-010",
    parameterKeys: ["roomCode", "utilization", "average"],
  },

  /* ---- Workflow 3: Student Arrangement (STU_*) ---- */
  {
    code: "STU_TEAM_SIZE_MIN",
    scope: "student-arrangement",
    category: "grouping",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "Minimum team size",
    description:
      "Each team must meet the configured minimum member count unless remainder policy allows.",
    explanationTemplate: "Team {teamLabel} has {size} members, below minimum {minSize}.",
    suggestedAction: "Merge small teams or enable remainder team policy.",
    testCaseId: "CP51-STU-001",
    parameterKeys: ["teamLabel", "size", "minSize"],
  },
  {
    code: "STU_TEAM_SIZE_MAX",
    scope: "student-arrangement",
    category: "grouping",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "Maximum team size",
    description: "Each team must not exceed the configured maximum member count.",
    explanationTemplate: "Team {teamLabel} has {size} members, exceeding maximum {maxSize}.",
    suggestedAction: "Reassign excess students to another team or raise maxSize.",
    testCaseId: "CP51-STU-002",
    parameterKeys: ["teamLabel", "size", "maxSize"],
  },
  {
    code: "STU_STUDENT_UNIQUE",
    scope: "student-arrangement",
    category: "conflict",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "Unique student team assignment",
    description: "Each student may belong to at most one team.",
    explanationTemplate: "Student {studentNumber} is assigned to more than one team.",
    suggestedAction: "Remove duplicate team memberships for this student.",
    testCaseId: "CP51-STU-003",
    parameterKeys: ["studentNumber"],
  },
  {
    code: "STU_EXCLUDED_STUDENT",
    scope: "student-arrangement",
    category: "integrity",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "Respect excluded student flag",
    description: "Students marked excluded must not be placed into active teams.",
    explanationTemplate: "Excluded student {studentNumber} was placed in team {teamLabel}.",
    suggestedAction: "Remove the excluded student from the team or clear the exclusion flag.",
    testCaseId: "CP51-STU-004",
    parameterKeys: ["studentNumber", "teamLabel"],
  },
  {
    code: "STU_REMAINDER_POLICY",
    scope: "student-arrangement",
    category: "grouping",
    severity: "hard",
    priority: "HIGH",
    defaultWeight: 0,
    label: "Remainder team policy",
    description:
      "When allowRemainderTeam is false, students cannot form an undersized remainder team.",
    explanationTemplate:
      "Team {teamLabel} is a remainder team of size {size}, which is disallowed by policy.",
    suggestedAction: "Adjust team size bounds or enable allowRemainderTeam.",
    testCaseId: "CP51-STU-005",
    parameterKeys: ["teamLabel", "size"],
  },
  {
    code: "STU_STUDENT_UNASSIGNED",
    scope: "student-arrangement",
    category: "integrity",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "All eligible students assigned",
    description: "Every non-excluded student must be assigned to a team.",
    explanationTemplate: "Student {studentNumber} was not assigned to any team.",
    suggestedAction: "Enable remainder teams or adjust min/max team sizes.",
    testCaseId: "CP51-STU-006",
    parameterKeys: ["studentNumber"],
  },
  {
    code: "STU_REQUIRED_SKILL_COVERAGE",
    scope: "student-arrangement",
    category: "skill_coverage",
    severity: "soft",
    priority: "HIGH",
    defaultWeight: 40,
    label: "Required skill coverage per team",
    description: "Prefer every team to cover all required verified skills from the policy.",
    explanationTemplate: "Team {teamLabel} is missing required skill {missingSkill}.",
    suggestedAction: "Swap members between teams to balance verified skill coverage.",
    testCaseId: "CP51-STU-007",
    parameterKeys: ["teamLabel", "missingSkill"],
  },
  {
    code: "STU_COHORT_DIVERSITY",
    scope: "student-arrangement",
    category: "preference",
    severity: "soft",
    priority: "MEDIUM",
    defaultWeight: 20,
    label: "Cross-cohort diversity",
    description: "Prefer mixing students across cohorts or departments within teams.",
    explanationTemplate: "Team {teamLabel} contains only members from cohort {cohort}.",
    suggestedAction: "Swap members with another cohort team if diversity is desired.",
    testCaseId: "CP51-STU-008",
    parameterKeys: ["teamLabel", "cohort"],
  },
  {
    code: "STU_TEAM_SIZE_BALANCE",
    scope: "student-arrangement",
    category: "preference",
    severity: "soft",
    priority: "LOW",
    defaultWeight: 15,
    label: "Balanced team sizes",
    description: "Minimize the difference between the largest and smallest team sizes.",
    explanationTemplate: "Team sizes range from {minTeamSize} to {maxTeamSize} (spread {spread}).",
    suggestedAction: "Redistribute members so team sizes differ by at most one student.",
    testCaseId: "CP51-STU-009",
    parameterKeys: ["minTeamSize", "maxTeamSize", "spread"],
  },

  /* ---- Workflow 4: Teacher Class Schedule (TCH_*) ---- */
  {
    code: "TCH_FACULTY_OVERLAP",
    scope: "teacher-schedule",
    category: "conflict",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "No faculty double-booking",
    description: "A faculty member cannot teach two classes during overlapping time slots.",
    explanationTemplate:
      "Faculty {facultyCode} is double-booked during overlapping slot {slotLabel}.",
    suggestedAction: "Move one of the faculty member's sessions to a free slot.",
    testCaseId: "CP51-TCH-001",
    parameterKeys: ["facultyCode", "slotLabel"],
  },
  {
    code: "TCH_FACULTY_UNAVAILABLE",
    scope: "teacher-schedule",
    category: "availability",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "Faculty availability window",
    description: "Faculty members may only be assigned inside their declared availability windows.",
    explanationTemplate: "Faculty {facultyCode} is scheduled in unavailable slot {slotLabel}.",
    suggestedAction: "Move the session into an available window for this faculty member.",
    testCaseId: "CP51-TCH-002",
    parameterKeys: ["facultyCode", "slotLabel"],
  },
  {
    code: "TCH_MAX_WEEKLY_HOURS",
    scope: "teacher-schedule",
    category: "workload",
    severity: "hard",
    priority: "HIGH",
    defaultWeight: 0,
    label: "Maximum weekly teaching hours",
    description: "Assigned weekly teaching hours must not exceed the faculty member's maximum.",
    explanationTemplate:
      "Faculty {facultyCode} is assigned {hours} hours, exceeding max {maxHours}.",
    suggestedAction: "Reassign one or more sessions to another qualified faculty member.",
    testCaseId: "CP51-TCH-003",
    parameterKeys: ["facultyCode", "hours", "maxHours"],
  },
  {
    code: "TCH_MIN_WEEKLY_HOURS",
    scope: "teacher-schedule",
    category: "workload",
    severity: "soft",
    priority: "MEDIUM",
    defaultWeight: 25,
    label: "Minimum weekly teaching hours",
    description: "Prefer meeting each faculty member's minimum weekly teaching hour target.",
    explanationTemplate:
      "Faculty {facultyCode} is assigned {hours} hours, below minimum {minHours}.",
    suggestedAction: "Review unassigned requirements or adjust workload targets.",
    testCaseId: "CP51-TCH-004",
    parameterKeys: ["facultyCode", "hours", "minHours"],
  },
  {
    code: "TCH_MAX_CONSECUTIVE_HOURS",
    scope: "teacher-schedule",
    category: "workload",
    severity: "hard",
    priority: "HIGH",
    defaultWeight: 0,
    label: "Maximum consecutive teaching hours",
    description: "Faculty members must not exceed their maximum consecutive back-to-back hours.",
    explanationTemplate:
      "Faculty {facultyCode} has {consecutiveHours} consecutive hours on {day}, exceeding limit {limit}.",
    suggestedAction: "Insert a break slot between sessions on that day.",
    testCaseId: "CP51-TCH-005",
    parameterKeys: ["facultyCode", "consecutiveHours", "day", "limit"],
  },
  {
    code: "TCH_REQUIREMENT_UNSCHEDULED",
    scope: "teacher-schedule",
    category: "integrity",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "All teaching sessions scheduled",
    description: "Every teaching requirement must have all required sessions per week scheduled.",
    explanationTemplate:
      "Requirement {courseCode} ({classGroup}) scheduled {scheduled}/{required} sessions.",
    suggestedAction: "Add available time slots or rooms compatible with this requirement.",
    testCaseId: "CP51-TCH-006",
    parameterKeys: ["courseCode", "classGroup", "scheduled", "required"],
  },
  {
    code: "TCH_CLASS_GROUP_OVERLAP",
    scope: "teacher-schedule",
    category: "conflict",
    severity: "hard",
    priority: "CRITICAL",
    defaultWeight: 0,
    label: "No class group double-booking",
    description: "A class group cannot be scheduled for two classes in overlapping time slots.",
    explanationTemplate:
      "Class group {classGroup} has overlapping classes during slot {slotLabel}.",
    suggestedAction: "Move one of the conflicting class sessions to a different slot.",
    testCaseId: "CP51-TCH-007",
    parameterKeys: ["classGroup", "slotLabel"],
  },
  {
    code: "TCH_MINIMIZE_IDLE_GAPS",
    scope: "teacher-schedule",
    category: "preference",
    severity: "soft",
    priority: "MEDIUM",
    defaultWeight: 20,
    label: "Minimize idle gaps between classes",
    description: "Prefer compact daily schedules with fewer idle gap periods for faculty.",
    explanationTemplate: "Faculty {facultyCode} has {gapCount} idle gap(s) on {day}.",
    suggestedAction: "Compact the faculty member's daily slots to reduce waiting time.",
    testCaseId: "CP51-TCH-008",
    parameterKeys: ["facultyCode", "gapCount", "day"],
  },
  {
    code: "TCH_BALANCED_WORKLOAD",
    scope: "teacher-schedule",
    category: "preference",
    severity: "soft",
    priority: "LOW",
    defaultWeight: 15,
    label: "Balanced weekly teaching distribution",
    description: "Prefer distributing faculty teaching load evenly across available days.",
    explanationTemplate:
      "Faculty {facultyCode} teaches {dayHours} hour(s) on {day} compared to daily average {average}.",
    suggestedAction: "Rebalance sessions across weekdays.",
    testCaseId: "CP51-TCH-009",
    parameterKeys: ["facultyCode", "dayHours", "day", "average"],
  },
];

const RULE_BY_CODE = new Map<string, RuleDefinition>(
  CONSTRAINT_RULE_CATALOGUE.map((rule) => [rule.code, rule])
);

const SCOPE_EXPECTED_PREFIX: Readonly<Record<ConstraintScope, string>> = {
  shared: "SYS_",
  "course-planner": "CBCS_",
  "exam-seating": "EXAM_",
  "student-arrangement": "STU_",
  "teacher-schedule": "TCH_",
};

/* -------------------------------------------------------------------------- */
/* Pure Deterministic Hashing & Formatting Helpers                            */
/* -------------------------------------------------------------------------- */

function fnv1a32(input: string, seed: number): number {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/**
 * Pure TypeScript 128-bit deterministic hex digest (zero Node/browser API dependency).
 */
export function deterministicHashHex(input: string): string {
  const h1 = fnv1a32(input, 0x811c9dc5);
  const h2 = fnv1a32(`${input}#2`, 0x01000193);
  const h3 = fnv1a32(`${input}#3`, 0x9e3779b9);
  const h4 = fnv1a32(`${input}#4`, 0x85ebca6b);
  return [h1, h2, h3, h4].map((n) => n.toString(16).padStart(8, "0")).join("");
}

/**
 * Produces a deterministic, RFC-4122-valid UUID string for a given namespace and key.
 * Guarantees stable IDs across repeated runs and strict Zod `.uuid()` compatibility.
 */
export function deterministicUuid(namespace: string, key: string): Uuid {
  const hex = deterministicHashHex(`${namespace}:${key}`);
  const timeLow = hex.slice(0, 8);
  const timeMid = hex.slice(8, 12);
  // Set version nibble to 5 (deterministic name-based UUID shape)
  const timeHiAndVersion = `5${hex.slice(13, 16)}`;
  // Set variant bits to 10xx (RFC 4122 variant)
  const clockSeqByte = (parseInt(hex.slice(16, 18), 16) & 0x3f) | 0x80;
  const clockSeq = `${clockSeqByte.toString(16).padStart(2, "0")}${hex.slice(18, 20)}`;
  const node = hex.slice(20, 32);
  return `${timeLow}-${timeMid}-${timeHiAndVersion}-${clockSeq}-${node}`;
}

/**
 * Canonical JSON serialization with sorted object keys for deterministic hashing.
 */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const sortedKeys = Object.keys(record).sort();
  const entries = sortedKeys
    .filter((key) => record[key] !== undefined)
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`);
  return `{${entries.join(",")}}`;
}

/**
 * Computes a deterministic hash representing the active constraint rule set.
 */
export function computeConstraintSetHash(rules: readonly ConstraintRule[]): string {
  const canonical = [...rules]
    .sort((a, b) => a.code.localeCompare(b.code) || a.id.localeCompare(b.id))
    .map((rule) => ({
      code: rule.code,
      confirmationStatus: rule.confirmationStatus,
      isEnabled: rule.isEnabled,
      parameters: rule.parameters,
      severity: rule.severity,
      weight: rule.weight ?? null,
      workflowKind: rule.workflowKind,
    }));
  return `cs-${deterministicHashHex(stableStringify(canonical))}`;
}

/**
 * Replaces `{placeholder}` tokens in a rule explanation template deterministically.
 */
export function formatRuleExplanation(
  template: string,
  params: Readonly<Record<string, string | number | boolean>>
): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) => {
    const value = params[key];
    return value === undefined ? match : String(value);
  });
}

/**
 * Maps a constraint severity (`hard` | `soft`) to a validation finding severity.
 */
export function severityToValidationSeverity(severity: ConstraintSeverity): ValidationSeverity {
  return severity === "hard" ? "error" : "warning";
}

/* -------------------------------------------------------------------------- */
/* Catalogue Query & Integrity Checks                                         */
/* -------------------------------------------------------------------------- */

export function getRuleDefinition(code: string): RuleDefinition | undefined {
  return RULE_BY_CODE.get(code);
}

export function listRulesForWorkflow(workflowKind: WorkflowKind): readonly RuleDefinition[] {
  return CONSTRAINT_RULE_CATALOGUE.filter(
    (rule) => rule.scope === "shared" || rule.scope === workflowKind
  );
}

export function listRulesBySeverity(
  severity: ConstraintSeverity,
  workflowKind?: WorkflowKind
): readonly RuleDefinition[] {
  const base = workflowKind ? listRulesForWorkflow(workflowKind) : CONSTRAINT_RULE_CATALOGUE;
  return base.filter((rule) => rule.severity === severity);
}

export function listRulesByCategory(
  category: ConstraintCategory,
  workflowKind?: WorkflowKind
): readonly RuleDefinition[] {
  const base = workflowKind ? listRulesForWorkflow(workflowKind) : CONSTRAINT_RULE_CATALOGUE;
  return base.filter((rule) => rule.category === category);
}

export function sortRulesByPriority(rules: readonly RuleDefinition[]): readonly RuleDefinition[] {
  return [...rules].sort((a, b) => {
    if (a.severity !== b.severity) {
      return a.severity === "hard" ? -1 : 1;
    }
    const rankDiff = CONSTRAINT_PRIORITY_RANK[b.priority] - CONSTRAINT_PRIORITY_RANK[a.priority];
    if (rankDiff !== 0) {
      return rankDiff;
    }
    return a.code.localeCompare(b.code);
  });
}

/**
 * Audits a rule catalogue for duplicate IDs, duplicate test case references,
 * invalid weights, missing metadata, and scope/prefix mismatches.
 */
export function checkRuleCatalogueIntegrity(
  catalogue: readonly RuleDefinition[] = CONSTRAINT_RULE_CATALOGUE
): CatalogueIntegrityReport {
  const issues: CatalogueIntegrityIssue[] = [];
  const seenCodes = new Set<string>();
  const seenTestCases = new Set<string>();

  let hardRuleCount = 0;
  let softRuleCount = 0;

  for (const rule of catalogue) {
    if (rule.severity === "hard") {
      hardRuleCount += 1;
    } else {
      softRuleCount += 1;
    }

    if (seenCodes.has(rule.code)) {
      issues.push({
        type: "duplicate_code",
        ruleCode: rule.code,
        message: `Duplicate rule code "${rule.code}" found in catalogue.`,
      });
    }
    seenCodes.add(rule.code);

    if (seenTestCases.has(rule.testCaseId)) {
      issues.push({
        type: "duplicate_test_case_id",
        ruleCode: rule.code,
        message: `Duplicate testCaseId "${rule.testCaseId}" on rule "${rule.code}".`,
      });
    }
    seenTestCases.add(rule.testCaseId);

    const expectedPrefix = SCOPE_EXPECTED_PREFIX[rule.scope];
    if (!rule.code.startsWith(expectedPrefix)) {
      issues.push({
        type: "scope_prefix_mismatch",
        ruleCode: rule.code,
        message: `Rule "${rule.code}" in scope "${rule.scope}" must start with "${expectedPrefix}".`,
      });
    }

    if (rule.severity === "hard" && rule.defaultWeight !== 0) {
      issues.push({
        type: "invalid_weight",
        ruleCode: rule.code,
        message: `Hard rule "${rule.code}" must have defaultWeight === 0 (found ${rule.defaultWeight}).`,
      });
    }
    if (rule.severity === "soft" && (rule.defaultWeight <= 0 || rule.defaultWeight > 1000)) {
      issues.push({
        type: "invalid_weight",
        ruleCode: rule.code,
        message: `Soft rule "${rule.code}" must have defaultWeight in (0, 1000] (found ${rule.defaultWeight}).`,
      });
    }

    if (
      !rule.label.trim() ||
      !rule.description.trim() ||
      !rule.explanationTemplate.trim() ||
      !rule.suggestedAction.trim() ||
      !rule.testCaseId.trim()
    ) {
      issues.push({
        type: "empty_field",
        ruleCode: rule.code,
        message: `Rule "${rule.code}" contains one or more empty metadata fields.`,
      });
    }
  }

  return {
    isValid: issues.length === 0,
    ruleCount: catalogue.length,
    hardRuleCount,
    softRuleCount,
    issues,
  };
}

/* -------------------------------------------------------------------------- */
/* Deterministic Rule Engine                                                  */
/* -------------------------------------------------------------------------- */

export function filterActiveConstraints(
  rules: readonly ConstraintRule[],
  workflowKind: WorkflowKind
): {
  readonly active: readonly ConstraintRule[];
  readonly skipped: readonly SkippedConstraint[];
} {
  const active: ConstraintRule[] = [];
  const skipped: SkippedConstraint[] = [];

  for (const rule of rules) {
    if (rule.workflowKind !== workflowKind) {
      skipped.push({
        constraintId: rule.id,
        ruleCode: rule.code,
        reason: "out_of_scope",
      });
      continue;
    }
    if (!rule.isEnabled) {
      skipped.push({
        constraintId: rule.id,
        ruleCode: rule.code,
        reason: "disabled",
      });
      continue;
    }
    if (rule.confirmationStatus === "rejected") {
      skipped.push({
        constraintId: rule.id,
        ruleCode: rule.code,
        reason: "rejected",
      });
      continue;
    }
    if (rule.confirmationStatus === "pending_confirmation") {
      skipped.push({
        constraintId: rule.id,
        ruleCode: rule.code,
        reason: "unconfirmed",
      });
      continue;
    }
    active.push(rule);
  }

  active.sort((a, b) => a.code.localeCompare(b.code) || a.id.localeCompare(b.id));
  skipped.sort(
    (a, b) => a.ruleCode.localeCompare(b.ruleCode) || a.constraintId.localeCompare(b.constraintId)
  );

  return { active, skipped };
}

export interface CreateFindingInput {
  readonly workspaceId: Uuid;
  readonly versionNumber: number;
  readonly ruleCode: string;
  readonly severity: ValidationSeverity;
  readonly entityRefs: readonly Uuid[];
  readonly message: string;
  readonly explanation: string;
  readonly suggestedAction?: string;
}

export function createFinding(input: CreateFindingInput): ValidationFinding {
  const sortedRefs = [...input.entityRefs].sort();
  const key = stableStringify({
    workspaceId: input.workspaceId,
    versionNumber: input.versionNumber,
    ruleCode: input.ruleCode,
    severity: input.severity,
    entityRefs: sortedRefs,
    message: input.message,
  });

  const finding: ValidationFinding = {
    id: deterministicUuid("zeroform-finding", key),
    ruleCode: input.ruleCode,
    severity: input.severity,
    entityRefs: sortedRefs,
    message: input.message,
    explanation: input.explanation,
    ...(input.suggestedAction ? { suggestedAction: input.suggestedAction } : {}),
  };

  return finding;
}

export interface BuildValidationReportInput {
  readonly workspaceId: Uuid;
  readonly versionNumber: number;
  readonly findings: readonly ValidationFinding[];
  readonly validatedAt: IsoTimestamp;
  readonly validatorVersion?: string;
}

export function buildValidationReport(input: BuildValidationReportInput): ValidationReport {
  const sortedFindings = [...input.findings].sort(
    (a, b) =>
      a.ruleCode.localeCompare(b.ruleCode) ||
      a.severity.localeCompare(b.severity) ||
      a.message.localeCompare(b.message) ||
      a.id.localeCompare(b.id)
  );

  let hardViolationCount = 0;
  let softWarningCount = 0;
  for (const finding of sortedFindings) {
    if (finding.severity === "error") {
      hardViolationCount += 1;
    } else if (finding.severity === "warning") {
      softWarningCount += 1;
    }
  }

  const reportKey = stableStringify({
    workspaceId: input.workspaceId,
    versionNumber: input.versionNumber,
    validatorVersion: input.validatorVersion ?? VALIDATOR_VERSION,
    findingIds: sortedFindings.map((f) => f.id),
  });

  return {
    id: deterministicUuid("zeroform-report", reportKey),
    workspaceId: input.workspaceId,
    versionNumber: input.versionNumber,
    validatorVersion: input.validatorVersion ?? VALIDATOR_VERSION,
    isValid: hardViolationCount === 0,
    hardViolationCount,
    softWarningCount,
    findings: sortedFindings,
    validatedAt: input.validatedAt,
  };
}

/**
 * Evaluates registered deterministic rule evaluators against a workflow context and
 * active confirmed constraints. Same inputs always produce identical outputs.
 */
export function evaluateRules<TContext>(
  context: RuleEvaluationContext<TContext>,
  evaluators: Readonly<Record<string, RuleEvaluator<TContext>>>
): RuleEngineOutcome {
  const { active, skipped } = filterActiveConstraints(context.rules, context.workflowKind);
  const constraintSetHash = computeConstraintSetHash(context.rules);
  const baseline = context.baselineSoftScore ?? DEFAULT_SOFT_SCORE_BASELINE;

  const activeByCode = new Map<string, ConstraintRule>();
  for (const rule of active) {
    // Unknown rule codes are reported explicitly and never silently dropped.
    if (!getRuleDefinition(rule.code)) {
      activeByCode.set(rule.code, rule);
    } else if (!activeByCode.has(rule.code)) {
      activeByCode.set(rule.code, rule);
    }
  }

  const findings: ValidationFinding[] = [];
  const evaluatedRuleCodes: string[] = [];
  let totalPenalty = 0;

  // Report unknown enabled rules explicitly
  for (const rule of active) {
    const def = getRuleDefinition(rule.code);
    if (!def) {
      const unknownDef = getRuleDefinition("SYS_UNKNOWN_RULE_CODE");
      findings.push(
        createFinding({
          workspaceId: context.workspaceId,
          versionNumber: context.versionNumber,
          ruleCode: "SYS_UNKNOWN_RULE_CODE",
          severity: "error",
          entityRefs: [rule.id],
          message: `Unknown constraint rule code "${rule.code}".`,
          explanation: formatRuleExplanation(
            unknownDef?.explanationTemplate ??
              "Constraint rule code {ruleCode} is not registered in the rule catalogue.",
            { ruleCode: rule.code }
          ),
          suggestedAction: unknownDef?.suggestedAction,
        })
      );
      evaluatedRuleCodes.push(rule.code);
    }
  }

  // Evaluate applicable registered rules in deterministic priority order
  const applicableDefinitions = sortRulesByPriority(listRulesForWorkflow(context.workflowKind));

  for (const definition of applicableDefinitions) {
    const evaluator = evaluators[definition.code];
    if (!evaluator) {
      continue;
    }

    const matchedRule = activeByCode.get(definition.code);
    const effectiveSeverity: ValidationSeverity = matchedRule
      ? severityToValidationSeverity(matchedRule.severity)
      : severityToValidationSeverity(definition.severity);
    const effectiveWeight =
      matchedRule?.weight !== undefined ? matchedRule.weight : definition.defaultWeight;

    evaluatedRuleCodes.push(definition.code);
    const drafts = evaluator(context.data, matchedRule, definition);

    for (const draft of drafts) {
      const severity = draft.severity ?? effectiveSeverity;
      if (severity === "warning") {
        totalPenalty += draft.penalty ?? effectiveWeight;
      }

      findings.push(
        createFinding({
          workspaceId: context.workspaceId,
          versionNumber: context.versionNumber,
          ruleCode: draft.ruleCode,
          severity,
          entityRefs: draft.entityRefs,
          message: draft.message,
          explanation: draft.explanation,
          suggestedAction: draft.suggestedAction ?? definition.suggestedAction,
        })
      );
    }
  }

  const report = buildValidationReport({
    workspaceId: context.workspaceId,
    versionNumber: context.versionNumber,
    findings,
    validatedAt: context.validatedAt,
  });

  const softScore = Math.max(0, Math.min(MAX_SOFT_SCORE, Math.round(baseline - totalPenalty)));

  return {
    findings: report.findings,
    hardViolationCount: report.hardViolationCount,
    softWarningCount: report.softWarningCount,
    softScore,
    isValid: report.isValid,
    constraintSetHash,
    skippedConstraints: skipped,
    evaluatedRuleCodes,
    report,
  };
}
