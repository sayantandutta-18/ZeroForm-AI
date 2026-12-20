/**
 * Typed repository interfaces and DTOs for workspace persistence (CP-28).
 * Services and route handlers depend solely on these interfaces, never raw storage details.
 */

import type {
  AuditEvent,
  ConstraintRule,
  ExtractionRecord,
  ExtractionReviewStatus,
  GeneratedSchedule,
  ImportBatch,
  ImportBatchStatus,
  InputDataset,
  JsonObject,
  PlanLifecycleState,
  Uuid,
  ValidationReport,
  WorkflowKind,
  Workspace,
  WorkspaceSummary,
  WorkspaceVersion,
} from "@/types";
import type {
  AccessPrincipal,
  TrackedExtractionRecord,
  WorkspaceAccessAction,
  WorkspaceImportProvenance,
} from "../adapters/index.ts";

export const DEMO_INSTITUTION_ID: Uuid = "00000000-0000-4000-8000-000000000001";
export const DEMO_ACTOR_ID: Uuid = "00000000-0000-4000-8000-000000000002";

export interface WorkspaceListFilter {
  workflowKind?: WorkflowKind;
  status?: PlanLifecycleState;
  includeArchived?: boolean;
}

export interface CreateWorkspaceRecordInput {
  workflowKind: WorkflowKind;
  title: string;
  description?: string;
  isDemo?: boolean;
  initialInputDataset?: InputDataset | null;
  initialConstraints?: readonly ConstraintRule[];
  changeSummary?: string;
  requestId?: string;
}

export interface UpdateWorkspaceRecordInput {
  title?: string;
  description?: string;
  status?: PlanLifecycleState;
  inputDataset?: InputDataset | null;
  constraints?: readonly ConstraintRule[];
  schedule?: GeneratedSchedule | null;
  validationReport?: ValidationReport | null;
  publishedVersion?: number | null;
  changeSummary?: string;
  requestId?: string;
}

export interface WorkspaceWithVersion {
  workspace: Workspace;
  currentVersionSnapshot: WorkspaceVersion | null;
}

export interface WorkspaceRepository {
  list(principal: AccessPrincipal, filter?: WorkspaceListFilter): Promise<WorkspaceSummary[]>;
  getById(
    principal: AccessPrincipal,
    workspaceId: Uuid,
    action?: WorkspaceAccessAction
  ): Promise<WorkspaceWithVersion>;
  create(
    principal: AccessPrincipal,
    input: CreateWorkspaceRecordInput
  ): Promise<WorkspaceWithVersion>;
  update(
    principal: AccessPrincipal,
    workspaceId: Uuid,
    expectedVersion: number,
    patch: UpdateWorkspaceRecordInput
  ): Promise<WorkspaceWithVersion>;
  createVersionSnapshot(
    principal: AccessPrincipal,
    workspaceId: Uuid,
    expectedVersion: number,
    snapshot: Omit<UpdateWorkspaceRecordInput, "title" | "description" | "publishedVersion"> & {
      lifecycleState: PlanLifecycleState;
      changeSummary: string;
    }
  ): Promise<WorkspaceWithVersion>;
  listVersions(principal: AccessPrincipal, workspaceId: Uuid): Promise<WorkspaceVersion[]>;
  getVersion(
    principal: AccessPrincipal,
    workspaceId: Uuid,
    versionNumber: number
  ): Promise<WorkspaceVersion>;
  archive(
    principal: AccessPrincipal,
    workspaceId: Uuid,
    expectedVersion: number,
    requestId?: string
  ): Promise<Workspace>;
  delete(principal: AccessPrincipal, workspaceId: Uuid, requestId?: string): Promise<void>;
  listAuditEvents(principal: AccessPrincipal, workspaceId?: Uuid): Promise<AuditEvent[]>;
  saveImportProvenance?(
    principal: AccessPrincipal,
    workspaceId: Uuid,
    input: {
      batch: ImportBatch;
      records: readonly ExtractionRecord[];
      requestId?: string;
    }
  ): Promise<void>;
  getImportProvenance?(
    principal: AccessPrincipal,
    workspaceId: Uuid
  ): Promise<WorkspaceImportProvenance>;
  reviewExtractionRecord?(
    principal: AccessPrincipal,
    workspaceId: Uuid,
    recordId: Uuid,
    input: {
      expectedVersion: number;
      reviewStatus: Exclude<ExtractionReviewStatus, "pending">;
      normalizedPayload?: JsonObject;
      requestId?: string;
    }
  ): Promise<{ workspace: WorkspaceWithVersion; record: TrackedExtractionRecord }>;
  markImportBatchStatus?(
    principal: AccessPrincipal,
    workspaceId: Uuid,
    batchId: Uuid,
    status: ImportBatchStatus
  ): Promise<ImportBatch | null>;
}
