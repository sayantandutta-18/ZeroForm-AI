/**
 * Canonical shared primitives, tenancy types, workflow identifiers, and API envelopes (CP-22).
 * Aligned with `docs/03-architecture/DOMAIN_MODEL_AND_GLOSSARY.md` and `docs/03-architecture/API.md`.
 */

export const DOMAIN_CONTRACT_VERSION = "1.0.0" as const;

export type Uuid = string;
export type IsoTimestamp = string;

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue =
  JsonPrimitive | readonly JsonValue[] | { readonly [key: string]: JsonValue };
export type JsonObject = { readonly [key: string]: JsonValue };

export const WORKFLOW_KINDS = [
  "course-planner",
  "student-arrangement",
  "exam-seating",
  "teacher-schedule",
] as const;

export type WorkflowKind = (typeof WORKFLOW_KINDS)[number];

export const PLAN_LIFECYCLE_STATES = [
  "DRAFT",
  "IMPORTING",
  "NEEDS_REVIEW",
  "READY_TO_SOLVE",
  "SOLVING",
  "GENERATED",
  "EDITING",
  "VALIDATED",
  "PENDING_APPROVAL",
  "PUBLISHED",
  "ARCHIVED",
  "IMPORT_FAILED",
  "SOLVER_FAILED",
  "VALIDATION_FAILED",
] as const;

export type PlanLifecycleState = (typeof PLAN_LIFECYCLE_STATES)[number];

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

export type AccountStatus = "active" | "invited" | "suspended";

export type MembershipRole =
  "owner" | "admin" | "scheduler" | "reviewer" | "viewer" | "auditor" | "demo_user";

export interface Institution {
  id: Uuid;
  name: string;
  slug: string;
  timezone: string;
  isDemo: boolean;
  createdAt: IsoTimestamp;
}

export interface User {
  id: Uuid;
  email: string;
  displayName: string;
  status: AccountStatus;
  createdAt: IsoTimestamp;
}

export interface Membership {
  id: Uuid;
  institutionId: Uuid;
  userId: Uuid;
  role: MembershipRole;
  status: AccountStatus;
  createdAt: IsoTimestamp;
}

export type ApiErrorCode =
  | "BAD_REQUEST"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VERSION_CONFLICT"
  | "FILE_TOO_LARGE"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "VALIDATION_FAILED"
  | "CONSTRAINT_VIOLATION"
  | "RATE_LIMITED"
  | "AI_PROVIDER_ERROR"
  | "SERVICE_UNAVAILABLE"
  | "INTERNAL_ERROR";

export interface ApiErrorDetail {
  field?: string;
  ruleCode?: string;
  reason: string;
}

export interface ApiResponseMeta {
  requestId: string;
  contractVersion?: typeof DOMAIN_CONTRACT_VERSION;
}

export interface ApiSuccessResponse<TData> {
  data: TData;
  meta: ApiResponseMeta;
}

export interface ApiErrorResponse {
  error: {
    code: ApiErrorCode;
    message: string;
    details?: readonly ApiErrorDetail[];
    requestId: string;
  };
}
