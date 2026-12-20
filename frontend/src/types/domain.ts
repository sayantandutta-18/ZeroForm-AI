/**
 * Canonical workspace envelope, import provenance, constraint, generation,
 * validation, approval, and audit domain types (CP-22).
 */

import type { IsoTimestamp, JsonObject, PlanLifecycleState, Uuid, WorkflowKind } from "./common.ts";
import type {
  WorkflowInputFor,
  WorkflowInputPayload,
  WorkflowOutputFor,
  WorkflowOutputPayload,
} from "./workflows.ts";

/* -------------------------------------------------------------------------- */
/* Workspace & Versioning Envelope                                            */
/* -------------------------------------------------------------------------- */

export interface Workspace<TKind extends WorkflowKind = WorkflowKind> {
  id: Uuid;
  institutionId: Uuid;
  ownerUserId: Uuid;
  workflowKind: TKind;
  title: string;
  description?: string;
  status: PlanLifecycleState;
  currentVersion: number;
  publishedVersion: number | null;
  isDemo: boolean;
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
  archivedAt: IsoTimestamp | null;
}

export interface WorkspaceSummary {
  id: Uuid;
  workflowKind: WorkflowKind;
  title: string;
  status: PlanLifecycleState;
  currentVersion: number;
  publishedVersion: number | null;
  isDemo: boolean;
  updatedAt: IsoTimestamp;
}

export interface WorkspaceVersion<TKind extends WorkflowKind = WorkflowKind> {
  id: Uuid;
  workspaceId: Uuid;
  versionNumber: number;
  lifecycleState: PlanLifecycleState;
  inputDataset: InputDataset<TKind> | null;
  constraints: readonly ConstraintRule[];
  schedule: GeneratedSchedule<TKind> | null;
  validationReport: ValidationReport | null;
  changeSummary: string;
  createdBy: Uuid;
  createdAt: IsoTimestamp;
}

/* -------------------------------------------------------------------------- */
/* Imports, Normalization & Provenance                                        */
/* -------------------------------------------------------------------------- */

export type ImportSourceKind = "csv" | "manual" | "seed" | "pdf" | "image";

export type ImportBatchStatus = "pending" | "processing" | "needs_review" | "confirmed" | "failed";

export type ExtractionReviewStatus = "pending" | "confirmed" | "corrected" | "rejected";

export interface SourceReference {
  fileName: string;
  rowNumber?: number;
  pageNumber?: number;
  columnName?: string;
}

export interface NormalizationWarning {
  code: string;
  field: string;
  rawValue: string;
  normalizedValue: string;
  message: string;
  sourceRef?: SourceReference;
}

export interface ImportBatch {
  id: Uuid;
  workspaceId: Uuid;
  sourceKind: ImportSourceKind;
  fileName: string;
  mimeType: string;
  byteSize: number;
  checksumSha256: string;
  status: ImportBatchStatus;
  rowCount: number;
  errorCount: number;
  createdBy: Uuid;
  createdAt: IsoTimestamp;
}

export interface ExtractionRecord {
  id: Uuid;
  importBatchId: Uuid;
  workspaceId: Uuid;
  recordType: string;
  sourceRef: SourceReference;
  rawPayload: JsonObject;
  normalizedPayload: JsonObject;
  confidence: number;
  reviewStatus: ExtractionReviewStatus;
  correctedBy: Uuid | null;
  correctedAt: IsoTimestamp | null;
}

export interface InputDataset<TKind extends WorkflowKind = WorkflowKind> {
  id: Uuid;
  workspaceId: Uuid;
  versionNumber: number;
  workflowKind: TKind;
  payload: TKind extends WorkflowKind ? WorkflowInputFor<TKind> : WorkflowInputPayload;
  sourceBatchIds: readonly Uuid[];
  normalizationWarnings: readonly NormalizationWarning[];
  updatedAt: IsoTimestamp;
}

/* -------------------------------------------------------------------------- */
/* Constraints & AI Rule Interpretation                                       */
/* -------------------------------------------------------------------------- */

export type ConstraintSeverity = "hard" | "soft";
export type ConstraintSourceType = "manual" | "ai_interpreted" | "template";
export type ConstraintConfirmationStatus = "pending_confirmation" | "confirmed" | "rejected";

export interface ConstraintRule {
  id: Uuid;
  workspaceId: Uuid;
  workflowKind: WorkflowKind;
  code: string;
  category: string;
  label: string;
  severity: ConstraintSeverity;
  weight?: number;
  parameters: JsonObject;
  sourceType: ConstraintSourceType;
  sourceText?: string;
  confidence?: number;
  confirmationStatus: ConstraintConfirmationStatus;
  confirmedBy: Uuid | null;
  confirmedAt: IsoTimestamp | null;
  isEnabled: boolean;
}

/* -------------------------------------------------------------------------- */
/* Assignments & Generation Metadata                                          */
/* -------------------------------------------------------------------------- */

export type SolverRunStatus = "completed" | "infeasible" | "timed_out" | "failed";

export interface AssignmentPosition {
  x?: number;
  y?: number;
  row?: number;
  column?: number;
  orderIndex?: number;
}

export interface AllocationAssignment {
  id: Uuid;
  workspaceId: Uuid;
  versionNumber: number;
  entityType: "course" | "student" | "candidate" | "teaching_requirement";
  entityId: Uuid;
  resourceId: Uuid;
  slotId: Uuid | null;
  position?: AssignmentPosition;
  isLocked: boolean;
  metadata?: JsonObject;
}

export interface GenerationMetadata {
  solverVersion: string;
  algorithm: string;
  seed?: number;
  durationMs: number;
  iterations: number;
  timedOut: boolean;
  constraintSetHash: string;
  aiAssisted: boolean;
  generatedBy: Uuid;
  generatedAt: IsoTimestamp;
}

export interface GeneratedSchedule<TKind extends WorkflowKind = WorkflowKind> {
  id: Uuid;
  workspaceId: Uuid;
  versionNumber: number;
  workflowKind: TKind;
  status: SolverRunStatus;
  output: TKind extends WorkflowKind ? WorkflowOutputFor<TKind> : WorkflowOutputPayload;
  assignments: readonly AllocationAssignment[];
  hardConstraintsPassed: boolean;
  softScore: number;
  explanations: readonly string[];
  metadata: GenerationMetadata;
}

/* -------------------------------------------------------------------------- */
/* Validation Findings & Reports                                              */
/* -------------------------------------------------------------------------- */

export type ValidationSeverity = "error" | "warning" | "info";

export interface ValidationFinding {
  id: Uuid;
  ruleCode: string;
  severity: ValidationSeverity;
  entityRefs: readonly Uuid[];
  message: string;
  explanation: string;
  suggestedAction?: string;
}

export interface ValidationReport {
  id: Uuid;
  workspaceId: Uuid;
  versionNumber: number;
  validatorVersion: string;
  isValid: boolean;
  hardViolationCount: number;
  softWarningCount: number;
  findings: readonly ValidationFinding[];
  validatedAt: IsoTimestamp;
}

/* -------------------------------------------------------------------------- */
/* Approvals & Audit Events                                                   */
/* -------------------------------------------------------------------------- */

export type ApprovalDecision = "approved" | "rejected";

export interface ApprovalRecord {
  id: Uuid;
  workspaceId: Uuid;
  versionNumber: number;
  decision: ApprovalDecision;
  reason: string;
  decidedBy: Uuid;
  decidedAt: IsoTimestamp;
}

export type AuditAction =
  | "workspace.created"
  | "workspace.updated"
  | "workspace.archived"
  | "workspace.deleted"
  | "import.uploaded"
  | "import.corrected"
  | "constraint.interpreted"
  | "constraint.confirmed"
  | "schedule.generated"
  | "schedule.moved"
  | "schedule.validated"
  | "schedule.approved"
  | "schedule.published"
  | "export.generated";

export interface AuditEvent {
  id: Uuid;
  institutionId: Uuid;
  workspaceId: Uuid | null;
  actorId: Uuid;
  action: AuditAction;
  resourceType: string;
  resourceId: Uuid;
  metadata: JsonObject;
  requestId: string;
  createdAt: IsoTimestamp;
}

/* -------------------------------------------------------------------------- */
/* Autosave & Version Recovery Policy (CP-30)                                 */
/* -------------------------------------------------------------------------- */

export type AutosaveStatus = "idle" | "dirty" | "saving" | "saved" | "conflict" | "error";

export type SaveReason = "autosave" | "manual_save" | "pre_generation" | "major_edit" | "restore";

export interface WorkspaceSavePolicy {
  debounceMs: number;
  maxPendingMs: number;
  snapshotBeforeGeneration: boolean;
  snapshotBeforeMajorEdit: boolean;
}

export interface WorkspacePersistenceMetadata {
  workspaceId: Uuid;
  lastSavedVersion: number;
  lastConfirmedVersion: number;
  lastSavedAt: IsoTimestamp;
  autosaveStatus: AutosaveStatus;
  hasUnsavedChanges: boolean;
  conflictVersion?: number;
}
