/**
 * Provider-agnostic persistence adapter contract and typed error hierarchy (CP-24).
 * Business logic and services depend strictly on `PersistenceAdapter`, never provider clients.
 */

import type {
  AuditEvent,
  ExtractionRecord,
  ExtractionReviewStatus,
  ImportBatch,
  ImportBatchStatus,
  IsoTimestamp,
  JsonObject,
  PlanLifecycleState,
  Uuid,
  WorkflowKind,
  Workspace,
  WorkspaceVersion,
} from "@/types";
import type { PersistenceProvider } from "../env.ts";

export interface ExtractionCorrectionEntry {
  readonly id: Uuid;
  readonly recordId: Uuid;
  readonly previousStatus: ExtractionReviewStatus;
  readonly nextStatus: ExtractionReviewStatus;
  readonly previousPayload: JsonObject;
  readonly nextPayload: JsonObject;
  readonly correctedBy: Uuid;
  readonly correctedAt: IsoTimestamp;
}

export interface TrackedExtractionRecord extends ExtractionRecord {
  correctionHistory: readonly ExtractionCorrectionEntry[];
}

export interface WorkspaceImportProvenance {
  readonly batches: readonly ImportBatch[];
  readonly records: readonly TrackedExtractionRecord[];
}

export interface RepositoryContext {
  institutionId: Uuid;
  actorId: Uuid;
}

export interface PersistenceHealth {
  provider: PersistenceProvider;
  ready: boolean;
  mode: "memory" | "file" | "remote";
  multiTenantIsolated: boolean;
  note: string;
}

export interface WorkspaceCreateInput {
  id?: Uuid;
  workflowKind: WorkflowKind;
  title: string;
  description?: string;
  status?: PlanLifecycleState;
  isDemo?: boolean;
  now?: IsoTimestamp;
}

export interface WorkspaceUpdatePatch {
  title?: string;
  description?: string;
  status?: PlanLifecycleState;
  publishedVersion?: number | null;
  archivedAt?: IsoTimestamp | null;
  incrementVersion?: boolean;
  now?: IsoTimestamp;
}

export class PersistenceError extends Error {
  readonly code:
    "NOT_FOUND" | "VERSION_CONFLICT" | "PUBLISHED_IMMUTABLE" | "PERSISTENCE_UNAVAILABLE";
  readonly statusCode: number;

  constructor(
    code: "NOT_FOUND" | "VERSION_CONFLICT" | "PUBLISHED_IMMUTABLE" | "PERSISTENCE_UNAVAILABLE",
    statusCode: number,
    message: string
  ) {
    super(message);
    this.name = "PersistenceError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export class EntityNotFoundError extends PersistenceError {
  constructor(entity: string, id: string) {
    super("NOT_FOUND", 404, `${entity} "${id}" was not found.`);
    this.name = "EntityNotFoundError";
  }
}

export class VersionConflictError extends PersistenceError {
  readonly expectedVersion: number;
  readonly actualVersion: number;

  constructor(workspaceId: string, expectedVersion: number, actualVersion: number) {
    super(
      "VERSION_CONFLICT",
      409,
      `Workspace "${workspaceId}" version conflict: expected ${expectedVersion}, actual ${actualVersion}.`
    );
    this.name = "VersionConflictError";
    this.expectedVersion = expectedVersion;
    this.actualVersion = actualVersion;
  }
}

export class PublishedImmutableError extends PersistenceError {
  constructor(workspaceId: string, action: string) {
    super(
      "PUBLISHED_IMMUTABLE",
      409,
      `Published workspace "${workspaceId}" cannot be ${action}; archive or create a new draft version.`
    );
    this.name = "PublishedImmutableError";
  }
}

export class PersistenceUnavailableError extends PersistenceError {
  constructor(message: string) {
    super("PERSISTENCE_UNAVAILABLE", 503, message);
    this.name = "PersistenceUnavailableError";
  }
}

export interface PersistenceAdapter {
  readonly provider: PersistenceProvider;
  healthCheck(): Promise<PersistenceHealth>;
  listWorkspaces(ctx: RepositoryContext): Promise<Workspace[]>;
  getWorkspace(ctx: RepositoryContext, workspaceId: Uuid): Promise<Workspace | null>;
  createWorkspace(ctx: RepositoryContext, input: WorkspaceCreateInput): Promise<Workspace>;
  updateWorkspace(
    ctx: RepositoryContext,
    workspaceId: Uuid,
    expectedVersion: number,
    patch: WorkspaceUpdatePatch
  ): Promise<Workspace>;
  deleteWorkspace(ctx: RepositoryContext, workspaceId: Uuid): Promise<void>;
  listVersions(ctx: RepositoryContext, workspaceId: Uuid): Promise<WorkspaceVersion[]>;
  getVersion(
    ctx: RepositoryContext,
    workspaceId: Uuid,
    versionNumber: number
  ): Promise<WorkspaceVersion | null>;
  appendVersion(ctx: RepositoryContext, version: WorkspaceVersion): Promise<WorkspaceVersion>;
  appendAuditEvent(event: AuditEvent): Promise<AuditEvent>;
  listAuditEvents(ctx: RepositoryContext, workspaceId?: Uuid): Promise<AuditEvent[]>;
  saveImportProvenance?(
    ctx: RepositoryContext,
    workspaceId: Uuid,
    input: { batch: ImportBatch; records: readonly TrackedExtractionRecord[] }
  ): Promise<void>;
  getImportProvenance?(
    ctx: RepositoryContext,
    workspaceId: Uuid
  ): Promise<WorkspaceImportProvenance>;
  updateImportBatchStatus?(
    ctx: RepositoryContext,
    workspaceId: Uuid,
    batchId: Uuid,
    status: ImportBatchStatus
  ): Promise<ImportBatch | null>;
  saveExtractionRecord?(
    ctx: RepositoryContext,
    record: TrackedExtractionRecord
  ): Promise<TrackedExtractionRecord>;
  reset(): Promise<void>;
}
