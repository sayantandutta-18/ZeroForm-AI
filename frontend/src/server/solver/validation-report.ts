/**
 * Unified Cross-Workflow Validation Report & `ValidatorPort` adapter (CP-63).
 *
 * Normalizes validation findings across all four workflows into a single
 * structure with severity (`error` | `warning` | `info`), rule code, affected
 * entity references, human-readable explanation, and suggested remediation.
 *
 * Pure module: reuses CP-51..CP-61 validators and canonical `@/types` contracts.
 */

import type {
  ConstraintRule,
  CoursePlannerInputPayload,
  CoursePlannerOutputPayload,
  ExamSeatingInputPayload,
  ExamSeatingOutputPayload,
  GeneratedSchedule,
  InputDataset,
  IsoTimestamp,
  StudentArrangementInputPayload,
  StudentArrangementOutputPayload,
  TeacherScheduleInputPayload,
  TeacherScheduleOutputPayload,
  Uuid,
  ValidationFinding,
  ValidationReport,
  ValidationSeverity,
  WorkflowInputPayload,
  WorkflowKind,
  WorkflowOutputPayload,
  Workspace,
} from "@/types";
import { validateCbcsSchedule } from "./cbcs-validator.ts";
import {
  VALIDATOR_VERSION,
  buildValidationReport,
  createFinding,
  getRuleDefinition,
  type ConstraintCategory,
  type ConstraintPriority,
  type RuleEngineOutcome,
} from "./constraints.ts";
import { validateExamSeating } from "./exam-seating.ts";
import { validateStudentArrangement } from "./student-grouping.ts";
import { validateTeacherSchedule } from "./teacher-schedule.ts";

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export interface ValidateWorkflowInput {
  readonly workspaceId: Uuid;
  readonly versionNumber: number;
  readonly workflowKind: WorkflowKind;
  readonly input: WorkflowInputPayload | null;
  readonly output: WorkflowOutputPayload | null;
  readonly constraints?: readonly ConstraintRule[];
  readonly validatedAt: IsoTimestamp;
}

export interface UnifiedValidationItem {
  readonly id: Uuid;
  readonly ruleCode: string;
  readonly severity: ValidationSeverity;
  readonly category: ConstraintCategory | "general";
  readonly priority: ConstraintPriority | "MEDIUM";
  readonly label: string;
  readonly entityRefs: readonly Uuid[];
  readonly message: string;
  readonly explanation: string;
  readonly suggestedAction: string;
}

export interface CrossWorkflowValidationView {
  readonly reportId: Uuid;
  readonly workspaceId: Uuid;
  readonly versionNumber: number;
  readonly workflowKind: WorkflowKind;
  readonly validatorVersion: string;
  readonly validatedAt: IsoTimestamp;
  readonly isValid: boolean;
  readonly publishEligible: boolean;
  readonly counts: {
    readonly error: number;
    readonly warning: number;
    readonly info: number;
    readonly total: number;
  };
  readonly items: readonly UnifiedValidationItem[];
  readonly bySeverity: {
    readonly error: readonly UnifiedValidationItem[];
    readonly warning: readonly UnifiedValidationItem[];
    readonly info: readonly UnifiedValidationItem[];
  };
}

/* -------------------------------------------------------------------------- */
/* Unified Workflow Validator                                                 */
/* -------------------------------------------------------------------------- */

function emptyOutputFor(kind: WorkflowKind): WorkflowOutputPayload {
  switch (kind) {
    case "course-planner":
      return { workflowKind: kind, totalCreditsPlanned: 0, placements: [], unplacedCourseIds: [] };
    case "exam-seating":
      return { workflowKind: kind, allocations: [], unseatedCandidateIds: [] };
    case "student-arrangement":
      return { workflowKind: kind, teams: [], unassignedStudentIds: [] };
    case "teacher-schedule":
      return { workflowKind: kind, assignments: [], unscheduledRequirementIds: [] };
  }
}

/**
 * Validates any workflow's input and output deterministically, returning both the
 * canonical `ValidationReport` and soft score / rule engine metadata.
 */
export function validateWorkflowSchedule(options: ValidateWorkflowInput): {
  readonly report: ValidationReport;
  readonly outcome: RuleEngineOutcome | null;
} {
  const constraints = options.constraints ?? [];

  if (!options.input) {
    const missingFinding = createFinding({
      workspaceId: options.workspaceId,
      versionNumber: options.versionNumber,
      ruleCode: "SYS_INPUT_COMPLETENESS",
      severity: "error",
      entityRefs: [options.workspaceId],
      message: "Input dataset is required before validation.",
      explanation: "Load a demo dataset or import/enter workflow inputs before validating.",
      suggestedAction: "Provide or import a valid input dataset for this workspace.",
    });
    const report = buildValidationReport({
      workspaceId: options.workspaceId,
      versionNumber: options.versionNumber,
      findings: [missingFinding],
      validatedAt: options.validatedAt,
      validatorVersion: VALIDATOR_VERSION,
    });
    return { report, outcome: null };
  }

  if (options.input.workflowKind !== options.workflowKind) {
    const mismatchFinding = createFinding({
      workspaceId: options.workspaceId,
      versionNumber: options.versionNumber,
      ruleCode: "SYS_INPUT_COMPLETENESS",
      severity: "error",
      entityRefs: [options.workspaceId],
      message: `Input workflowKind "${options.input.workflowKind}" does not match "${options.workflowKind}".`,
      explanation: "The saved input dataset belongs to a different workflow type.",
      suggestedAction: "Reload or re-import the dataset for the active workflow.",
    });
    const report = buildValidationReport({
      workspaceId: options.workspaceId,
      versionNumber: options.versionNumber,
      findings: [mismatchFinding],
      validatedAt: options.validatedAt,
      validatorVersion: VALIDATOR_VERSION,
    });
    return { report, outcome: null };
  }

  const effectiveOutput = options.output ?? emptyOutputFor(options.workflowKind);
  if (effectiveOutput.workflowKind !== options.workflowKind) {
    const outMismatch = createFinding({
      workspaceId: options.workspaceId,
      versionNumber: options.versionNumber,
      ruleCode: "SYS_INPUT_COMPLETENESS",
      severity: "error",
      entityRefs: [options.workspaceId],
      message: `Output workflowKind "${effectiveOutput.workflowKind}" does not match "${options.workflowKind}".`,
      explanation: "The generated schedule payload belongs to a different workflow type.",
      suggestedAction: "Regenerate the schedule for this workflow.",
    });
    const report = buildValidationReport({
      workspaceId: options.workspaceId,
      versionNumber: options.versionNumber,
      findings: [outMismatch],
      validatedAt: options.validatedAt,
      validatorVersion: VALIDATOR_VERSION,
    });
    return { report, outcome: null };
  }

  let outcome: RuleEngineOutcome;
  switch (options.workflowKind) {
    case "course-planner":
      outcome = validateCbcsSchedule({
        workspaceId: options.workspaceId,
        versionNumber: options.versionNumber,
        input: options.input as CoursePlannerInputPayload,
        output: effectiveOutput as CoursePlannerOutputPayload,
        constraints,
        validatedAt: options.validatedAt,
      });
      break;
    case "exam-seating":
      outcome = validateExamSeating({
        workspaceId: options.workspaceId,
        versionNumber: options.versionNumber,
        input: options.input as ExamSeatingInputPayload,
        output: effectiveOutput as ExamSeatingOutputPayload,
        constraints,
        validatedAt: options.validatedAt,
      });
      break;
    case "student-arrangement":
      outcome = validateStudentArrangement({
        workspaceId: options.workspaceId,
        versionNumber: options.versionNumber,
        input: options.input as StudentArrangementInputPayload,
        output: effectiveOutput as StudentArrangementOutputPayload,
        constraints,
        validatedAt: options.validatedAt,
      });
      break;
    case "teacher-schedule":
      outcome = validateTeacherSchedule({
        workspaceId: options.workspaceId,
        versionNumber: options.versionNumber,
        input: options.input as TeacherScheduleInputPayload,
        output: effectiveOutput as TeacherScheduleOutputPayload,
        constraints,
        validatedAt: options.validatedAt,
      });
      break;
  }

  if (!options.output) {
    const infoFinding = createFinding({
      workspaceId: options.workspaceId,
      versionNumber: options.versionNumber,
      ruleCode: "SYS_SCHEDULE_NOT_GENERATED",
      severity: "info",
      entityRefs: [options.workspaceId],
      message: "No schedule has been generated yet; validated against an empty draft.",
      explanation: "Run schedule generation to populate assignments and clear unplaced warnings.",
      suggestedAction: "Click Generate Schedule to produce assignments.",
    });
    const combinedReport = buildValidationReport({
      workspaceId: options.workspaceId,
      versionNumber: options.versionNumber,
      findings: [...outcome.findings, infoFinding],
      validatedAt: options.validatedAt,
      validatorVersion: VALIDATOR_VERSION,
    });
    return { report: combinedReport, outcome };
  }

  return { report: outcome.report, outcome };
}

/* -------------------------------------------------------------------------- */
/* Cross-Workflow Report Formatter                                            */
/* -------------------------------------------------------------------------- */

const SEVERITY_ORDER: Readonly<Record<ValidationSeverity, number>> = {
  error: 0,
  warning: 1,
  info: 2,
};

function enrichFinding(finding: ValidationFinding): UnifiedValidationItem {
  const def = getRuleDefinition(finding.ruleCode);
  return {
    id: finding.id,
    ruleCode: finding.ruleCode,
    severity: finding.severity,
    category: def?.category ?? "general",
    priority: def?.priority ?? "MEDIUM",
    label: def?.label ?? finding.ruleCode,
    entityRefs: finding.entityRefs,
    message: finding.message,
    explanation: finding.explanation,
    suggestedAction:
      finding.suggestedAction ??
      def?.suggestedAction ??
      "Review the affected entities and re-run validation.",
  };
}

/**
 * Formats any `ValidationReport` into a unified cross-workflow UI/API view model
 * grouped by severity (`error`, `warning`, `info`) with enriched rule metadata.
 */
export function formatUnifiedValidationReport(
  workflowKind: WorkflowKind,
  report: ValidationReport
): CrossWorkflowValidationView {
  const items = report.findings
    .map(enrichFinding)
    .sort(
      (a, b) =>
        SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
        a.ruleCode.localeCompare(b.ruleCode) ||
        a.id.localeCompare(b.id)
    );

  const errorItems = items.filter((item) => item.severity === "error");
  const warningItems = items.filter((item) => item.severity === "warning");
  const infoItems = items.filter((item) => item.severity === "info");

  return {
    reportId: report.id,
    workspaceId: report.workspaceId,
    versionNumber: report.versionNumber,
    workflowKind,
    validatorVersion: report.validatorVersion,
    validatedAt: report.validatedAt,
    isValid: report.isValid,
    publishEligible: report.isValid && errorItems.length === 0,
    counts: {
      error: errorItems.length,
      warning: warningItems.length,
      info: infoItems.length,
      total: items.length,
    },
    items,
    bySeverity: {
      error: errorItems,
      warning: warningItems,
      info: infoItems,
    },
  };
}

/**
 * Creates an adapter matching Laptop 2's `ValidatorPort` interface in `service.types.ts`.
 */
export function createDeterministicValidatorPort() {
  return {
    async validate(input: {
      workspace: Workspace;
      versionNumber: number;
      dataset: InputDataset | null;
      constraints: readonly ConstraintRule[];
      schedule: GeneratedSchedule | null;
    }): Promise<ValidationReport> {
      const { report } = validateWorkflowSchedule({
        workspaceId: input.workspace.id,
        versionNumber: input.versionNumber,
        workflowKind: input.workspace.workflowKind,
        input: input.dataset?.payload ?? null,
        output: input.schedule?.output ?? null,
        constraints: input.constraints,
        validatedAt: new Date().toISOString(),
      });
      return report;
    },
  };
}
