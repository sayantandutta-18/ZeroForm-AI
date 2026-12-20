import type { WorkspaceInputMode } from "./workspace-creation.ts";
import type {
  ConstraintRule,
  GeneratedSchedule,
  InputDataset,
  PlanLifecycleState,
  ValidationFinding,
  ValidationReport,
  WorkflowKind,
  WorkflowModuleDescriptor,
  WorkspaceVersion,
} from "../types/index.ts";

export type WorkspacePanelFilter = "all" | "inputs" | "constraints" | "results" | "validation";

export interface WorkspaceHeaderSnapshot {
  id: string;
  title: string;
  description?: string;
  status: PlanLifecycleState;
  currentVersion: number;
  publishedVersion: number | null;
  updatedAtLabel: string;
  isSamplePreview: boolean;
  inputMode?: WorkspaceInputMode;
}

export interface WorkspaceShellModel {
  workflow: WorkflowModuleDescriptor;
  workspace: WorkspaceHeaderSnapshot | null;
  inputDataset: InputDataset | null;
  constraints: readonly ConstraintRule[];
  schedule: GeneratedSchedule | null;
  validationReport: ValidationReport | null;
  versionHistory?: readonly WorkspaceVersion[];
  loadError?: string;
}

export interface WorkspaceMetricItem {
  label: string;
  value: string;
}

export interface WorkspaceRecordPreviewRow {
  id: string;
  primary: string;
  secondary: string;
  badge: string;
}

export interface WorkflowInputSummary {
  hasData: boolean;
  entityHeading: string;
  metrics: readonly WorkspaceMetricItem[];
  expectedColumns: readonly string[];
  rows: readonly WorkspaceRecordPreviewRow[];
  totalRowCount: number;
}

export interface ConstraintSummaryModel {
  totalCount: number;
  hardRules: readonly ConstraintRule[];
  softRules: readonly ConstraintRule[];
  confirmedCount: number;
  pendingCount: number;
  enabledCount: number;
}

export interface ResultsCanvasSummary {
  state: "ready" | "generated" | "attention" | "empty";
  headline: string;
  description: string;
  metrics: readonly WorkspaceMetricItem[];
  rows: readonly WorkspaceRecordPreviewRow[];
  totalRowCount: number;
}

export interface ValidationReadinessCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface ValidationSummaryModel {
  status: "valid" | "issues" | "ready" | "needs_input";
  headline: string;
  hardViolationCount: number;
  softWarningCount: number;
  validatedAtLabel: string | null;
  validatorVersion: string | null;
  findings: readonly ValidationFinding[];
  readinessChecks: readonly ValidationReadinessCheck[];
}

const WORKFLOW_INPUT_BLUEPRINTS: Record<
  WorkflowKind,
  {
    entityHeading: string;
    expectedColumns: readonly string[];
    defaultMetrics: readonly WorkspaceMetricItem[];
  }
> = {
  "course-planner": {
    entityHeading: "Course Catalogue & Slot Matrix",
    expectedColumns: ["Course Code & Title", "Credits & Department", "Category", "Required Rooms"],
    defaultMetrics: [
      { label: "Courses", value: "0 loaded" },
      { label: "Credit Bounds", value: "Configured at import" },
      { label: "Rooms & Slots", value: "Pending dataset" },
    ],
  },
  "student-arrangement": {
    entityHeading: "Student Roster & Skill Matrix",
    expectedColumns: ["Student Name & ID", "Cohort & Department", "Verified Skills"],
    defaultMetrics: [
      { label: "Students", value: "0 loaded" },
      { label: "Team Size Policy", value: "Min / Max bounds" },
      { label: "Skill Coverage", value: "Pending roster" },
    ],
  },
  "exam-seating": {
    entityHeading: "Candidates, Session & Room Benches",
    expectedColumns: ["Exam Room & Bench Grid", "Candidate & Course", "Accessibility / Blocked"],
    defaultMetrics: [
      { label: "Candidates", value: "0 loaded" },
      { label: "Exam Rooms", value: "0 loaded" },
      { label: "Separation Gap", value: "Enforced at validation" },
    ],
  },
  "teacher-schedule": {
    entityHeading: "Faculty Workload & Availability",
    expectedColumns: ["Faculty / Requirement", "Weekly Load & Group", "Availability Window"],
    defaultMetrics: [
      { label: "Faculty", value: "0 loaded" },
      { label: "Teaching Loads", value: "0 loaded" },
      { label: "Consecutive Cap", value: "Per-faculty policy" },
    ],
  },
};

export function summarizeWorkflowInputs(
  workflowKind: WorkflowKind,
  inputDataset: InputDataset | null
): WorkflowInputSummary {
  const blueprint = WORKFLOW_INPUT_BLUEPRINTS[workflowKind];
  if (!inputDataset) {
    return {
      hasData: false,
      entityHeading: blueprint.entityHeading,
      metrics: blueprint.defaultMetrics,
      expectedColumns: blueprint.expectedColumns,
      rows: [],
      totalRowCount: 0,
    };
  }

  const payload = inputDataset.payload;
  switch (payload.workflowKind) {
    case "course-planner": {
      const decimalLabel = payload.creditPolicy.allowDecimalCredits ? "decimal OK" : "whole only";
      return {
        hasData: payload.courses.length > 0,
        entityHeading: blueprint.entityHeading,
        metrics: [
          { label: "Academic Term", value: payload.academicTerm },
          {
            label: "Credit Policy",
            value: `${payload.creditPolicy.minCredits}–${payload.creditPolicy.maxCredits} (${decimalLabel})`,
          },
          {
            label: "Catalog Capacity",
            value: `${payload.courses.length} courses · ${payload.rooms.length} rooms · ${payload.timeSlots.length} slots`,
          },
        ],
        expectedColumns: blueprint.expectedColumns,
        rows: payload.courses.slice(0, 6).map((course) => ({
          id: course.id,
          primary: `${course.code} — ${course.title}`,
          secondary: `${course.departmentCode} · ${course.credits} cr · ${course.expectedEnrollment} students`,
          badge: course.category,
        })),
        totalRowCount: payload.courses.length,
      };
    }
    case "student-arrangement": {
      const excludedCount = payload.students.filter((student) => student.isExcluded).length;
      return {
        hasData: payload.students.length > 0,
        entityHeading: blueprint.entityHeading,
        metrics: [
          { label: "Cohort", value: payload.cohortLabel },
          {
            label: "Team Policy",
            value: `${payload.policy.minSize}–${payload.policy.maxSize} per team`,
          },
          {
            label: "Roster",
            value: `${payload.students.length} students (${excludedCount} excluded) · ${payload.policy.requiredSkillsPerTeam.length} required skills`,
          },
        ],
        expectedColumns: blueprint.expectedColumns,
        rows: payload.students.slice(0, 6).map((student) => ({
          id: student.id,
          primary: `${student.studentNumber} — ${student.displayName}`,
          secondary: `${student.cohort} · ${student.departmentCode} · Skills: ${
            student.verifiedSkills.length > 0 ? student.verifiedSkills.join(", ") : "None"
          }`,
          badge: student.isExcluded ? "Excluded" : "Eligible",
        })),
        totalRowCount: payload.students.length,
      };
    }
    case "exam-seating": {
      const totalSeats = payload.rooms.reduce((sum, room) => sum + room.seats.length, 0);
      const blockedSeats = payload.rooms.reduce(
        (sum, room) => sum + room.seats.filter((seat) => seat.isBlocked).length,
        0
      );
      return {
        hasData: payload.candidates.length > 0 || payload.rooms.length > 0,
        entityHeading: blueprint.entityHeading,
        metrics: [
          {
            label: "Exam Session",
            value: `${payload.session.code} (${payload.session.examDate})`,
          },
          {
            label: "Seat Inventory",
            value: `${totalSeats - blockedSeats} usable seats across ${payload.rooms.length} rooms (${blockedSeats} blocked)`,
          },
          {
            label: "Candidates & Gap",
            value: `${payload.candidates.length} candidates · min gap ${payload.policy.minimumSeatGap}`,
          },
        ],
        expectedColumns: blueprint.expectedColumns,
        rows: payload.rooms.slice(0, 6).map((room) => {
          const usable = room.seats.filter((seat) => !seat.isBlocked).length;
          const accessible = room.seats.filter((seat) => seat.isAccessible).length;
          return {
            id: room.id,
            primary: `${room.code} — ${room.name}`,
            secondary: `${room.rows}x${room.columns} matrix · ${usable}/${room.seats.length} usable seats`,
            badge: accessible > 0 ? `${accessible} accessible` : "Standard",
          };
        }),
        totalRowCount: payload.rooms.length,
      };
    }
    case "teacher-schedule": {
      const totalSessions = payload.requirements.reduce(
        (sum, requirement) => sum + requirement.sessionsPerWeek,
        0
      );
      return {
        hasData: payload.faculty.length > 0 || payload.requirements.length > 0,
        entityHeading: blueprint.entityHeading,
        metrics: [
          { label: "Academic Term", value: payload.academicTerm },
          {
            label: "Faculty & Loads",
            value: `${payload.faculty.length} instructors · ${payload.requirements.length} sections (${totalSessions} hrs/wk)`,
          },
          {
            label: "Resources",
            value: `${payload.rooms.length} rooms · ${payload.timeSlots.length} weekly slots`,
          },
        ],
        expectedColumns: blueprint.expectedColumns,
        rows: payload.faculty.slice(0, 6).map((member) => ({
          id: member.id,
          primary: `${member.facultyCode} — ${member.displayName}`,
          secondary: `${member.departmentCode} · ${member.minWeeklyHours}–${member.maxWeeklyHours}h/wk · max ${member.maxConsecutiveHours} consecutive`,
          badge: `${member.availableWindows.length} days`,
        })),
        totalRowCount: payload.faculty.length,
      };
    }
  }
}

export function summarizeConstraints(
  constraints: readonly ConstraintRule[]
): ConstraintSummaryModel {
  const hardRules = constraints.filter((rule) => rule.severity === "hard");
  const softRules = constraints.filter((rule) => rule.severity === "soft");
  const confirmedCount = constraints.filter(
    (rule) => rule.confirmationStatus === "confirmed"
  ).length;
  const pendingCount = constraints.filter(
    (rule) => rule.confirmationStatus === "pending_confirmation"
  ).length;
  const enabledCount = constraints.filter((rule) => rule.isEnabled).length;

  return {
    totalCount: constraints.length,
    hardRules,
    softRules,
    confirmedCount,
    pendingCount,
    enabledCount,
  };
}

export function summarizeResultsCanvas(
  workflow: WorkflowModuleDescriptor,
  inputDataset: InputDataset | null,
  schedule: GeneratedSchedule | null
): ResultsCanvasSummary {
  if (!schedule) {
    if (inputDataset) {
      return {
        state: "ready",
        headline: `${workflow.shortTitle} Dataset Ready for Validation & Generation`,
        description: `Expected deterministic output: ${workflow.outputsSummary}. Review loaded inputs and confirmed constraints before running generation.`,
        metrics: [
          { label: "Output Target", value: workflow.outputsSummary },
          { label: "Schedule Version", value: "Not generated yet" },
          { label: "Run Mode", value: "Deterministic solver" },
        ],
        rows: [],
        totalRowCount: 0,
      };
    }
    return {
      state: "empty",
      headline: `No ${workflow.shortTitle} Schedule Generated Yet`,
      description: `Load a synthetic sample dataset, import a file, or enter records manually to populate the ${workflow.title} canvas.`,
      metrics: [
        { label: "Output Target", value: workflow.outputsSummary },
        { label: "Supported Inputs", value: workflow.inputsSummary },
        { label: "Schedule Version", value: "Pending inputs" },
      ],
      rows: [],
      totalRowCount: 0,
    };
  }

  const isHealthy = schedule.status === "completed" && schedule.hardConstraintsPassed;
  const baseMetrics: WorkspaceMetricItem[] = [
    { label: "Solver Status", value: schedule.status.toUpperCase() },
    {
      label: "Hard Rules",
      value: schedule.hardConstraintsPassed ? "All satisfied" : "Violation detected",
    },
    {
      label: "Soft Score",
      value: `${schedule.softScore} (${schedule.metadata.durationMs}ms · ${schedule.metadata.solverVersion})`,
    },
  ];

  let rows: WorkspaceRecordPreviewRow[] = [];
  let totalRowCount = 0;

  switch (schedule.output.workflowKind) {
    case "course-planner": {
      totalRowCount = schedule.output.placements.length;
      rows = schedule.output.placements.slice(0, 6).map((placement) => ({
        id: placement.assignmentId,
        primary: `${placement.courseCode} (Sec ${placement.section})`,
        secondary: `Enrolled ${placement.enrolledCount} · Room ${placement.roomId.slice(0, 8)} · Slot ${placement.slotId.slice(0, 8)}`,
        badge: placement.isLocked ? "Locked" : "Placed",
      }));
      break;
    }
    case "student-arrangement": {
      totalRowCount = schedule.output.teams.length;
      rows = schedule.output.teams.slice(0, 6).map((team) => ({
        id: team.teamId,
        primary: team.teamLabel,
        secondary: `${team.memberStudentIds.length} members · Covered: ${team.coveredSkills.join(", ") || "None"}`,
        badge: team.missingSkills.length === 0 ? "Balanced" : `${team.missingSkills.length} gap`,
      }));
      break;
    }
    case "exam-seating": {
      totalRowCount = schedule.output.allocations.length;
      rows = schedule.output.allocations.slice(0, 6).map((allocation) => ({
        id: allocation.assignmentId,
        primary: `${allocation.candidateNumber} → Seat ${allocation.seatLabel}`,
        secondary: `Room ${allocation.roomId.slice(0, 8)}`,
        badge: allocation.isLocked ? "Locked" : "Seated",
      }));
      break;
    }
    case "teacher-schedule": {
      totalRowCount = schedule.output.assignments.length;
      rows = schedule.output.assignments.slice(0, 6).map((assignment) => ({
        id: assignment.assignmentId,
        primary: `${assignment.courseCode} (${assignment.classGroup})`,
        secondary: `Room ${assignment.roomId.slice(0, 8)} · Slot ${assignment.slotId.slice(0, 8)}`,
        badge: assignment.isLocked ? "Locked" : "Assigned",
      }));
      break;
    }
  }

  return {
    state: isHealthy ? "generated" : "attention",
    headline: isHealthy
      ? `Generated ${workflow.shortTitle} Output (${totalRowCount} allocations)`
      : `Generation Finished with Status: ${schedule.status}`,
    description:
      schedule.explanations[0] ??
      `Deterministic engine (${schedule.metadata.algorithm}) produced ${totalRowCount} output entries.`,
    metrics: baseMetrics,
    rows,
    totalRowCount,
  };
}

export function summarizeValidation(
  inputDataset: InputDataset | null,
  constraints: readonly ConstraintRule[],
  validationReport: ValidationReport | null
): ValidationSummaryModel {
  const constraintSummary = summarizeConstraints(constraints);
  const readinessChecks: ValidationReadinessCheck[] = [
    {
      id: "dataset",
      label: "Structured input dataset",
      passed: Boolean(inputDataset),
      detail: inputDataset
        ? `Version ${inputDataset.versionNumber} dataset attached`
        : "Load sample data, import a file, or enter records manually",
    },
    {
      id: "constraints",
      label: "Confirmed rule set",
      passed: constraintSummary.confirmedCount > 0 && constraintSummary.pendingCount === 0,
      detail:
        constraintSummary.totalCount === 0
          ? "No workflow constraints configured yet"
          : `${constraintSummary.confirmedCount}/${constraintSummary.totalCount} confirmed (${constraintSummary.pendingCount} pending)`,
    },
    {
      id: "report",
      label: "Deterministic validation run",
      passed: Boolean(validationReport?.isValid),
      detail: validationReport
        ? `${validationReport.hardViolationCount} hard errors, ${validationReport.softWarningCount} soft warnings`
        : "Run validation after inputs and rules are ready",
    },
  ];

  if (validationReport) {
    return {
      status: validationReport.isValid ? "valid" : "issues",
      headline: validationReport.isValid
        ? "All Hard Constraints Verified"
        : `${validationReport.hardViolationCount} Hard Error(s) · ${validationReport.softWarningCount} Warning(s)`,
      hardViolationCount: validationReport.hardViolationCount,
      softWarningCount: validationReport.softWarningCount,
      validatedAtLabel: validationReport.validatedAt.slice(0, 10),
      validatorVersion: validationReport.validatorVersion,
      findings: validationReport.findings,
      readinessChecks,
    };
  }

  return {
    status: inputDataset ? "ready" : "needs_input",
    headline: inputDataset
      ? "Ready for Deterministic Validation"
      : "Waiting for Dataset Before Validation",
    hardViolationCount: 0,
    softWarningCount: 0,
    validatedAtLabel: null,
    validatorVersion: null,
    findings: [],
    readinessChecks,
  };
}
