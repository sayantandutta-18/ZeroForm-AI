/**
 * Shared domain contract primitives aligned with `docs/01-product/USER_JOURNEYS.md`.
 * Full entity models are implemented in CP-21 and CP-22.
 */

export type WorkflowKind =
  "course-planner" | "student-arrangement" | "exam-seating" | "teacher-schedule";

export type PlanLifecycleState =
  | "DRAFT"
  | "IMPORTING"
  | "NEEDS_REVIEW"
  | "READY_TO_SOLVE"
  | "SOLVING"
  | "GENERATED"
  | "EDITING"
  | "VALIDATED"
  | "PENDING_APPROVAL"
  | "PUBLISHED"
  | "ARCHIVED"
  | "IMPORT_FAILED"
  | "SOLVER_FAILED"
  | "VALIDATION_FAILED";

export interface WorkflowModuleDescriptor {
  id: WorkflowKind;
  title: string;
  shortTitle: string;
  routeSlug: string;
  href: string;
  summary: string;
  inputsSummary: string;
  outputsSummary: string;
}
