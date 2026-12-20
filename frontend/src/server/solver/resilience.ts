/**
 * Practical performance budgets, dataset size guards, client render pagination,
 * and cancellation/timeout resilience helpers (CP-78).
 *
 * Pure module: reuses `SCHEMA_LIMITS` from `@/schemas` and `solveWorkflow` from
 * `./shared-solver.ts`.
 */

import { SCHEMA_LIMITS } from "../schemas.ts";
import type { WorkflowInputPayload, WorkflowKind } from "@/types";
import {
  DEFAULT_MAX_ITERATIONS,
  DEFAULT_TIMEOUT_MS,
  solveWorkflow,
  type SolveWorkflowOptions,
  type SolveWorkflowResult,
} from "./shared-solver.ts";

/* -------------------------------------------------------------------------- */
/* Performance Budgets                                                        */
/* -------------------------------------------------------------------------- */

export const PERFORMANCE_BUDGETS = {
  upload: {
    maxCsvBytes: SCHEMA_LIMITS.maxCsvBytes,
    maxDocumentBytes: SCHEMA_LIMITS.maxDocumentBytes,
    maxImportRows: SCHEMA_LIMITS.maxImportRows,
  },
  dataset: {
    maxCourses: SCHEMA_LIMITS.maxCourses,
    maxRooms: SCHEMA_LIMITS.maxRooms,
    maxTimeSlots: SCHEMA_LIMITS.maxTimeSlots,
    maxStudents: SCHEMA_LIMITS.maxStudents,
    maxCandidates: SCHEMA_LIMITS.maxCandidates,
    maxFaculty: SCHEMA_LIMITS.maxFaculty,
    maxRequirements: SCHEMA_LIMITS.maxRequirements,
  },
  generation: {
    defaultTimeoutMs: DEFAULT_TIMEOUT_MS,
    maxTimeoutMs: 30_000,
    defaultMaxIterations: DEFAULT_MAX_ITERATIONS,
    maxIterationsCap: 100_000,
  },
  rendering: {
    maxRowsWithoutPagination: 250,
    defaultPageSize: 100,
  },
} as const;

export interface DatasetBudgetCheck {
  readonly workflowKind: WorkflowKind;
  readonly withinBudget: boolean;
  readonly requiresPagination: boolean;
  readonly primaryEntityCount: number;
  readonly violations: readonly string[];
}

export interface PaginatedSlice<T> {
  readonly items: readonly T[];
  readonly page: number;
  readonly pageSize: number;
  readonly totalItems: number;
  readonly totalPages: number;
  readonly hasNextPage: boolean;
  readonly hasPreviousPage: boolean;
}

/* -------------------------------------------------------------------------- */
/* Dataset Size & Render Budget Guards                                        */
/* -------------------------------------------------------------------------- */

export function evaluateDatasetBudget(input: WorkflowInputPayload): DatasetBudgetCheck {
  const violations: string[] = [];
  let primaryEntityCount = 0;

  switch (input.workflowKind) {
    case "course-planner":
      primaryEntityCount = input.courses.length;
      if (input.courses.length > PERFORMANCE_BUDGETS.dataset.maxCourses) {
        violations.push(
          `Course count (${input.courses.length}) exceeds limit (${PERFORMANCE_BUDGETS.dataset.maxCourses}).`
        );
      }
      if (input.rooms.length > PERFORMANCE_BUDGETS.dataset.maxRooms) {
        violations.push(
          `Room count (${input.rooms.length}) exceeds limit (${PERFORMANCE_BUDGETS.dataset.maxRooms}).`
        );
      }
      if (input.timeSlots.length > PERFORMANCE_BUDGETS.dataset.maxTimeSlots) {
        violations.push(
          `Time slot count (${input.timeSlots.length}) exceeds limit (${PERFORMANCE_BUDGETS.dataset.maxTimeSlots}).`
        );
      }
      break;

    case "exam-seating":
      primaryEntityCount = input.candidates.length;
      if (input.candidates.length > PERFORMANCE_BUDGETS.dataset.maxCandidates) {
        violations.push(
          `Candidate count (${input.candidates.length}) exceeds limit (${PERFORMANCE_BUDGETS.dataset.maxCandidates}).`
        );
      }
      if (input.rooms.length > PERFORMANCE_BUDGETS.dataset.maxRooms) {
        violations.push(
          `Exam room count (${input.rooms.length}) exceeds limit (${PERFORMANCE_BUDGETS.dataset.maxRooms}).`
        );
      }
      break;

    case "student-arrangement":
      primaryEntityCount = input.students.length;
      if (input.students.length > PERFORMANCE_BUDGETS.dataset.maxStudents) {
        violations.push(
          `Student count (${input.students.length}) exceeds limit (${PERFORMANCE_BUDGETS.dataset.maxStudents}).`
        );
      }
      break;

    case "teacher-schedule":
      primaryEntityCount = input.requirements.length;
      if (input.faculty.length > PERFORMANCE_BUDGETS.dataset.maxFaculty) {
        violations.push(
          `Faculty count (${input.faculty.length}) exceeds limit (${PERFORMANCE_BUDGETS.dataset.maxFaculty}).`
        );
      }
      if (input.requirements.length > PERFORMANCE_BUDGETS.dataset.maxRequirements) {
        violations.push(
          `Teaching requirement count (${input.requirements.length}) exceeds limit (${PERFORMANCE_BUDGETS.dataset.maxRequirements}).`
        );
      }
      if (input.rooms.length > PERFORMANCE_BUDGETS.dataset.maxRooms) {
        violations.push(
          `Room count (${input.rooms.length}) exceeds limit (${PERFORMANCE_BUDGETS.dataset.maxRooms}).`
        );
      }
      if (input.timeSlots.length > PERFORMANCE_BUDGETS.dataset.maxTimeSlots) {
        violations.push(
          `Time slot count (${input.timeSlots.length}) exceeds limit (${PERFORMANCE_BUDGETS.dataset.maxTimeSlots}).`
        );
      }
      break;
  }

  return {
    workflowKind: input.workflowKind,
    withinBudget: violations.length === 0,
    requiresPagination: primaryEntityCount > PERFORMANCE_BUDGETS.rendering.maxRowsWithoutPagination,
    primaryEntityCount,
    violations,
  };
}

/**
 * Deterministically slices any large assignment/entity list for bounded client rendering.
 */
export function paginateRenderItems<T>(
  items: readonly T[],
  requestedPage = 1,
  requestedPageSize = PERFORMANCE_BUDGETS.rendering.defaultPageSize
): PaginatedSlice<T> {
  const pageSize = Math.max(1, Math.min(500, Math.trunc(requestedPageSize)));
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const page = Math.max(1, Math.min(totalPages, Math.trunc(requestedPage)));
  const start = (page - 1) * pageSize;

  return {
    items: items.slice(start, start + pageSize),
    page,
    pageSize,
    totalItems,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1,
  };
}

/**
 * Executes `solveWorkflow` with an optional `AbortSignal` and returns measured elapsed time.
 * If already aborted, gracefully returns a `timed_out`/cancelled result without partial mutations.
 */
export function runBoundedSolverWithCancellation(
  options: SolveWorkflowOptions,
  abortSignal?: AbortSignal
): SolveWorkflowResult & { readonly elapsedMs: number } {
  const start = performance.now();
  const isCancelled = Boolean(options.cancelled || abortSignal?.aborted);
  const result = solveWorkflow({
    ...options,
    cancelled: isCancelled,
  });
  const elapsedMs = Math.round((performance.now() - start) * 100) / 100;

  return {
    ...result,
    elapsedMs,
  };
}
