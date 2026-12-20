/**
 * Unified Shared Solver Strategy across all four ZeroForm AI workflows (CP-62).
 *
 * Provides deterministic ordering, constraint prioritization, bounded search/time
 * budget enforcement, lock extraction & preservation, cancellation handling, and a
 * `SolverPort`-compatible adapter for Laptop 2's orchestration layer.
 *
 * Pure module: same inputs always produce identical deterministic schedules.
 */

import type {
  ConstraintRule,
  CoursePlacement,
  CoursePlannerInputPayload,
  CoursePlannerOutputPayload,
  ExamSeatAllocation,
  ExamSeatingInputPayload,
  ExamSeatingOutputPayload,
  GeneratedSchedule,
  InputDataset,
  IsoTimestamp,
  StudentArrangementInputPayload,
  StudentArrangementOutputPayload,
  StudentTeamPod,
  TeacherScheduleInputPayload,
  TeacherScheduleOutputPayload,
  TeachingAssignment,
  Uuid,
  WorkflowInputPayload,
  WorkflowKind,
  Workspace,
} from "@/types";
import { generateCbcsSchedule } from "./cbcs-generator.ts";
import {
  SOLVER_VERSION,
  computeConstraintSetHash,
  deterministicUuid,
  type RuleEngineOutcome,
} from "./constraints.ts";
import { generateExamSeating } from "./exam-seating.ts";
import { generateStudentGroups } from "./student-grouping.ts";
import { generateTeacherSchedule } from "./teacher-schedule.ts";

/* -------------------------------------------------------------------------- */
/* Types & Constants                                                          */
/* -------------------------------------------------------------------------- */

export const DEFAULT_MAX_ITERATIONS = 10000;
export const DEFAULT_TIMEOUT_MS = 5000;

export interface SolveWorkflowOptions {
  readonly workspaceId: Uuid;
  readonly versionNumber: number;
  readonly workflowKind: WorkflowKind;
  readonly input: WorkflowInputPayload | null;
  readonly constraints?: readonly ConstraintRule[];
  readonly previousSchedule?: GeneratedSchedule | null;
  readonly preserveLockedAssignments?: boolean;
  readonly maxIterations?: number;
  readonly timeoutMs?: number;
  readonly cancelled?: boolean;
  readonly generatedBy: Uuid;
  readonly generatedAt: IsoTimestamp;
}

export interface SolveWorkflowResult {
  readonly schedule: GeneratedSchedule;
  readonly validation: RuleEngineOutcome | null;
  readonly lockedPreservedCount: number;
  readonly cancelled: boolean;
}

export interface SolverBenchmarkMetrics {
  readonly workflowKind: WorkflowKind;
  readonly status: GeneratedSchedule["status"];
  readonly iterations: number;
  readonly elapsedMs: number;
  readonly hardConstraintsPassed: boolean;
  readonly softScore: number;
}

/* -------------------------------------------------------------------------- */
/* Lock Extraction Helpers                                                    */
/* -------------------------------------------------------------------------- */

export function extractLockedCoursePlacements(
  previousSchedule: GeneratedSchedule | null | undefined
): readonly CoursePlacement[] {
  if (!previousSchedule || previousSchedule.output.workflowKind !== "course-planner") {
    return [];
  }
  return (previousSchedule.output as CoursePlannerOutputPayload).placements.filter(
    (p) => p.isLocked
  );
}

export function extractLockedExamAllocations(
  previousSchedule: GeneratedSchedule | null | undefined
): readonly ExamSeatAllocation[] {
  if (!previousSchedule || previousSchedule.output.workflowKind !== "exam-seating") {
    return [];
  }
  return (previousSchedule.output as ExamSeatingOutputPayload).allocations.filter(
    (a) => a.isLocked
  );
}

export function extractLockedStudentTeams(
  previousSchedule: GeneratedSchedule | null | undefined
): readonly StudentTeamPod[] {
  if (!previousSchedule || previousSchedule.output.workflowKind !== "student-arrangement") {
    return [];
  }
  return (previousSchedule.output as StudentArrangementOutputPayload).teams.filter(
    (t) => t.isLocked
  );
}

export function extractLockedTeacherAssignments(
  previousSchedule: GeneratedSchedule | null | undefined
): readonly TeachingAssignment[] {
  if (!previousSchedule || previousSchedule.output.workflowKind !== "teacher-schedule") {
    return [];
  }
  return (previousSchedule.output as TeacherScheduleOutputPayload).assignments.filter(
    (a) => a.isLocked
  );
}

function emptyOutputForKind(kind: WorkflowKind): GeneratedSchedule["output"] {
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

function buildAbortedSchedule(
  options: SolveWorkflowOptions,
  reason: "cancelled" | "missing_input" | "workflow_mismatch"
): GeneratedSchedule {
  const constraints = options.constraints ?? [];
  const constraintSetHash = computeConstraintSetHash(constraints);
  const status = reason === "cancelled" ? "timed_out" : "failed";

  const explanation =
    reason === "cancelled"
      ? "Solver execution was cancelled before completion; no partial mutations were applied."
      : reason === "missing_input"
        ? "Cannot generate schedule without a valid input dataset."
        : `Input payload workflowKind does not match workspace workflowKind "${options.workflowKind}".`;

  return {
    id: deterministicUuid(
      "aborted-schedule",
      `${options.workspaceId}:${options.versionNumber}:${options.workflowKind}:${reason}`
    ),
    workspaceId: options.workspaceId,
    versionNumber: options.versionNumber,
    workflowKind: options.workflowKind,
    status,
    output: emptyOutputForKind(options.workflowKind),
    assignments: [],
    hardConstraintsPassed: false,
    softScore: 0,
    explanations: [explanation],
    metadata: {
      solverVersion: SOLVER_VERSION,
      algorithm: "shared-solver-strategy-v1",
      seed: 0,
      durationMs: 0,
      iterations: 0,
      timedOut: reason === "cancelled",
      constraintSetHash,
      aiAssisted: false,
      generatedBy: options.generatedBy,
      generatedAt: options.generatedAt,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Unified Deterministic Solver Strategy                                      */
/* -------------------------------------------------------------------------- */

/**
 * Executes bounded deterministic scheduling for any of the four ZeroForm AI workflows.
 * Preserves locked assignments, enforces iteration & time budgets, and supports cancellation.
 */
export function solveWorkflow(options: SolveWorkflowOptions): SolveWorkflowResult {
  const preserveLocks = options.preserveLockedAssignments ?? true;
  const maxIterations = Math.max(
    1,
    Math.min(100000, options.maxIterations ?? DEFAULT_MAX_ITERATIONS)
  );
  const timeoutMs = Math.max(1, Math.min(30000, options.timeoutMs ?? DEFAULT_TIMEOUT_MS));

  if (options.cancelled) {
    return {
      schedule: buildAbortedSchedule(options, "cancelled"),
      validation: null,
      lockedPreservedCount: 0,
      cancelled: true,
    };
  }

  if (!options.input) {
    return {
      schedule: buildAbortedSchedule(options, "missing_input"),
      validation: null,
      lockedPreservedCount: 0,
      cancelled: false,
    };
  }

  if (options.input.workflowKind !== options.workflowKind) {
    return {
      schedule: buildAbortedSchedule(options, "workflow_mismatch"),
      validation: null,
      lockedPreservedCount: 0,
      cancelled: false,
    };
  }

  // Scale effective iteration cap gently with timeoutMs budget while keeping determinism.
  const budgetCappedIterations = Math.max(1, Math.min(maxIterations, timeoutMs * 25));
  const constraints = options.constraints ?? [];

  switch (options.workflowKind) {
    case "course-planner": {
      const lockedPlacements = preserveLocks
        ? extractLockedCoursePlacements(options.previousSchedule)
        : [];
      const res = generateCbcsSchedule({
        workspaceId: options.workspaceId,
        versionNumber: options.versionNumber,
        input: options.input as CoursePlannerInputPayload,
        constraints,
        lockedPlacements,
        maxIterations: budgetCappedIterations,
        generatedBy: options.generatedBy,
        generatedAt: options.generatedAt,
      });
      return {
        schedule: res.schedule,
        validation: res.validation,
        lockedPreservedCount: lockedPlacements.length,
        cancelled: false,
      };
    }

    case "exam-seating": {
      const lockedAllocations = preserveLocks
        ? extractLockedExamAllocations(options.previousSchedule)
        : [];
      const res = generateExamSeating({
        workspaceId: options.workspaceId,
        versionNumber: options.versionNumber,
        input: options.input as ExamSeatingInputPayload,
        constraints,
        lockedAllocations,
        maxIterations: budgetCappedIterations,
        generatedBy: options.generatedBy,
        generatedAt: options.generatedAt,
      });
      return {
        schedule: res.schedule,
        validation: res.validation,
        lockedPreservedCount: lockedAllocations.length,
        cancelled: false,
      };
    }

    case "student-arrangement": {
      const lockedTeams = preserveLocks ? extractLockedStudentTeams(options.previousSchedule) : [];
      const res = generateStudentGroups({
        workspaceId: options.workspaceId,
        versionNumber: options.versionNumber,
        input: options.input as StudentArrangementInputPayload,
        constraints,
        lockedTeams,
        maxIterations: budgetCappedIterations,
        generatedBy: options.generatedBy,
        generatedAt: options.generatedAt,
      });
      return {
        schedule: res.schedule,
        validation: res.validation,
        lockedPreservedCount: lockedTeams.length,
        cancelled: false,
      };
    }

    case "teacher-schedule": {
      const lockedAssignments = preserveLocks
        ? extractLockedTeacherAssignments(options.previousSchedule)
        : [];
      const res = generateTeacherSchedule({
        workspaceId: options.workspaceId,
        versionNumber: options.versionNumber,
        input: options.input as TeacherScheduleInputPayload,
        constraints,
        lockedAssignments,
        maxIterations: budgetCappedIterations,
        generatedBy: options.generatedBy,
        generatedAt: options.generatedAt,
      });
      return {
        schedule: res.schedule,
        validation: res.validation,
        lockedPreservedCount: lockedAssignments.length,
        cancelled: false,
      };
    }
  }
}

/**
 * Creates an adapter matching Laptop 2's `SolverPort` interface in `service.types.ts`
 * so `GenerationService` can delegate directly to the Phase 06 deterministic solver.
 */
export function createDeterministicSolverPort() {
  return {
    async solve(input: {
      workspace: Workspace;
      versionNumber: number;
      dataset: InputDataset | null;
      constraints: readonly ConstraintRule[];
      preserveLockedAssignments: boolean;
      maxIterations: number;
      timeoutMs: number;
      actorId: Uuid;
      previousSchedule?: GeneratedSchedule | null;
    }): Promise<GeneratedSchedule> {
      const result = solveWorkflow({
        workspaceId: input.workspace.id,
        versionNumber: input.versionNumber,
        workflowKind: input.workspace.workflowKind,
        input: input.dataset?.payload ?? null,
        constraints: input.constraints,
        previousSchedule: input.previousSchedule ?? null,
        preserveLockedAssignments: input.preserveLockedAssignments,
        maxIterations: input.maxIterations,
        timeoutMs: input.timeoutMs,
        generatedBy: input.actorId,
        generatedAt: new Date().toISOString(),
      });
      return result.schedule;
    },
  };
}

/**
 * Runs a single deterministic benchmark pass on a workflow input and measures wall-clock time.
 */
export function benchmarkSolverWorkflow(options: SolveWorkflowOptions): SolverBenchmarkMetrics {
  const start = performance.now();
  const result = solveWorkflow(options);
  const elapsedMs = Math.round((performance.now() - start) * 100) / 100;

  return {
    workflowKind: options.workflowKind,
    status: result.schedule.status,
    iterations: result.schedule.metadata.iterations,
    elapsedMs,
    hardConstraintsPassed: result.schedule.hardConstraintsPassed,
    softScore: result.schedule.softScore,
  };
}
