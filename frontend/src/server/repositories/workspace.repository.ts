/**
 * Concrete WorkspaceRepository implementation backed by `PersistenceAdapter` (CP-28).
 * Enforces access policies, optimistic version checks, immutable snapshots, and audit logging.
 */

import { randomUUID } from "node:crypto";
import type {
  AuditAction,
  AuditEvent,
  ExtractionRecord,
  ExtractionReviewStatus,
  ImportBatch,
  ImportBatchStatus,
  JsonObject,
  Uuid,
  Workspace,
  WorkspaceSummary,
  WorkspaceVersion,
} from "@/types";
import {
  AccessControlError,
  EntityNotFoundError,
  PublishedImmutableError,
  VersionConflictError,
  assertCanCreateWorkspace,
  assertWorkspaceAccess,
  getDefaultPersistenceAdapter,
  type AccessPrincipal,
  type PersistenceAdapter,
  type RepositoryContext,
  type TrackedExtractionRecord,
  type WorkspaceAccessAction,
  type WorkspaceImportProvenance,
} from "../adapters/index.ts";
import {
  DEMO_ACTOR_ID,
  DEMO_INSTITUTION_ID,
  type CreateWorkspaceRecordInput,
  type UpdateWorkspaceRecordInput,
  type WorkspaceListFilter,
  type WorkspaceRepository,
  type WorkspaceWithVersion,
} from "./workspace-repository.types.ts";

function resolveContext(principal: AccessPrincipal): RepositoryContext {
  if (principal.isDemoMode && !principal.isAuthenticated) {
    return {
      institutionId: DEMO_INSTITUTION_ID,
      actorId: DEMO_ACTOR_ID,
    };
  }
  if (!principal.isAuthenticated || !principal.userId || !principal.institutionId) {
    throw new AccessControlError(
      "UNAUTHENTICATED",
      401,
      "Authentication is required to access workspaces."
    );
  }
  return {
    institutionId: principal.institutionId,
    actorId: principal.userId,
  };
}

function canReadInList(principal: AccessPrincipal, workspace: Workspace): boolean {
  try {
    assertWorkspaceAccess(principal, workspace, "read");
    return true;
  } catch (error) {
    if (error instanceof AccessControlError) {
      return false;
    }
    throw error;
  }
}

function toSummary(workspace: Workspace): WorkspaceSummary {
  return {
    id: workspace.id,
    workflowKind: workspace.workflowKind,
    title: workspace.title,
    status: workspace.status,
    currentVersion: workspace.currentVersion,
    publishedVersion: workspace.publishedVersion,
    isDemo: workspace.isDemo,
    updatedAt: workspace.updatedAt,
  };
}

export class PersistenceWorkspaceRepository implements WorkspaceRepository {
  private readonly adapter: PersistenceAdapter;

  constructor(adapter: PersistenceAdapter) {
    this.adapter = adapter;
  }

  private async recordAudit(
    ctx: RepositoryContext,
    action: AuditAction,
    resourceType: string,
    resourceId: Uuid,
    workspaceId: Uuid | null,
    metadata: JsonObject,
    requestId?: string
  ): Promise<void> {
    const event: AuditEvent = {
      id: randomUUID(),
      institutionId: ctx.institutionId,
      workspaceId,
      actorId: ctx.actorId,
      action,
      resourceType,
      resourceId,
      metadata,
      requestId: requestId ?? randomUUID(),
      createdAt: new Date().toISOString(),
    };
    await this.adapter.appendAuditEvent(event);
  }

  private async getAuthorizedWorkspace(
    principal: AccessPrincipal,
    workspaceId: Uuid,
    action: "read" | "write" | "delete"
  ): Promise<{ ctx: RepositoryContext; workspace: Workspace }> {
    const ctx = resolveContext(principal);
    const workspace = await this.adapter.getWorkspace(ctx, workspaceId);
    if (!workspace) {
      throw new EntityNotFoundError("Workspace", workspaceId);
    }
    assertWorkspaceAccess(principal, workspace, action);
    return { ctx, workspace };
  }

  async list(
    principal: AccessPrincipal,
    filter: WorkspaceListFilter = {}
  ): Promise<WorkspaceSummary[]> {
    const ctx = resolveContext(principal);
    const all = await this.adapter.listWorkspaces(ctx);

    return all
      .filter((ws) => canReadInList(principal, ws))
      .filter((ws) => (filter.workflowKind ? ws.workflowKind === filter.workflowKind : true))
      .filter((ws) => (filter.status ? ws.status === filter.status : true))
      .filter((ws) => (filter.includeArchived ? true : ws.status !== "ARCHIVED"))
      .map(toSummary);
  }

  async getById(
    principal: AccessPrincipal,
    workspaceId: Uuid,
    action: WorkspaceAccessAction = "read"
  ): Promise<WorkspaceWithVersion> {
    const { ctx, workspace } = await this.getAuthorizedWorkspace(principal, workspaceId, action);
    const currentVersionSnapshot = await this.adapter.getVersion(
      ctx,
      workspace.id,
      workspace.currentVersion
    );
    return { workspace, currentVersionSnapshot };
  }

  async create(
    principal: AccessPrincipal,
    input: CreateWorkspaceRecordInput
  ): Promise<WorkspaceWithVersion> {
    const ctx = resolveContext(principal);
    assertCanCreateWorkspace(principal, input.isDemo);

    const now = new Date().toISOString();
    const isDemo =
      principal.isDemoMode && !principal.isAuthenticated ? true : (input.isDemo ?? false);
    const workspace = await this.adapter.createWorkspace(ctx, {
      workflowKind: input.workflowKind,
      title: input.title,
      description: input.description,
      status: "DRAFT",
      isDemo,
      now,
    });

    const initialVersion: WorkspaceVersion = {
      id: randomUUID(),
      workspaceId: workspace.id,
      versionNumber: workspace.currentVersion,
      lifecycleState: workspace.status,
      inputDataset: input.initialInputDataset
        ? {
            ...input.initialInputDataset,
            workspaceId: workspace.id,
            versionNumber: workspace.currentVersion,
          }
        : null,
      constraints: input.initialConstraints ? [...input.initialConstraints] : [],
      schedule: null,
      validationReport: null,
      changeSummary: input.changeSummary ?? "Initial workspace created",
      createdBy: ctx.actorId,
      createdAt: now,
    };

    const storedVersion = await this.adapter.appendVersion(ctx, initialVersion);
    await this.recordAudit(
      ctx,
      "workspace.created",
      "workspace",
      workspace.id,
      workspace.id,
      { workflowKind: workspace.workflowKind, versionNumber: workspace.currentVersion },
      input.requestId
    );

    return {
      workspace,
      currentVersionSnapshot: storedVersion,
    };
  }

  async update(
    principal: AccessPrincipal,
    workspaceId: Uuid,
    expectedVersion: number,
    patch: UpdateWorkspaceRecordInput
  ): Promise<WorkspaceWithVersion> {
    const { ctx, workspace } = await this.getAuthorizedWorkspace(principal, workspaceId, "write");
    if (workspace.status === "ARCHIVED") {
      throw new PublishedImmutableError(workspaceId, "modified while archived");
    }

    const previousSnapshot = await this.adapter.getVersion(
      ctx,
      workspace.id,
      workspace.currentVersion
    );
    const now = new Date().toISOString();

    const updated = await this.adapter.updateWorkspace(ctx, workspaceId, expectedVersion, {
      title: patch.title,
      description: patch.description,
      status: patch.status,
      publishedVersion: patch.publishedVersion,
      now,
    });

    const nextSnapshot: WorkspaceVersion = {
      id: randomUUID(),
      workspaceId: updated.id,
      versionNumber: updated.currentVersion,
      lifecycleState: updated.status,
      inputDataset:
        patch.inputDataset !== undefined
          ? patch.inputDataset
            ? {
                ...patch.inputDataset,
                workspaceId: updated.id,
                versionNumber: updated.currentVersion,
              }
            : null
          : (previousSnapshot?.inputDataset ?? null),
      constraints:
        patch.constraints !== undefined
          ? [...patch.constraints]
          : (previousSnapshot?.constraints ?? []),
      schedule:
        patch.schedule !== undefined ? patch.schedule : (previousSnapshot?.schedule ?? null),
      validationReport:
        patch.validationReport !== undefined
          ? patch.validationReport
          : (previousSnapshot?.validationReport ?? null),
      changeSummary: patch.changeSummary ?? `Updated to version ${updated.currentVersion}`,
      createdBy: ctx.actorId,
      createdAt: now,
    };

    const storedVersion = await this.adapter.appendVersion(ctx, nextSnapshot);
    await this.recordAudit(
      ctx,
      "workspace.updated",
      "workspace",
      updated.id,
      updated.id,
      {
        fromVersion: expectedVersion,
        toVersion: updated.currentVersion,
        status: updated.status,
      },
      patch.requestId
    );

    return {
      workspace: updated,
      currentVersionSnapshot: storedVersion,
    };
  }

  async createVersionSnapshot(
    principal: AccessPrincipal,
    workspaceId: Uuid,
    expectedVersion: number,
    snapshot: Omit<UpdateWorkspaceRecordInput, "title" | "description" | "publishedVersion"> & {
      lifecycleState: Workspace["status"];
      changeSummary: string;
    }
  ): Promise<WorkspaceWithVersion> {
    return this.update(principal, workspaceId, expectedVersion, {
      status: snapshot.lifecycleState,
      inputDataset: snapshot.inputDataset,
      constraints: snapshot.constraints,
      schedule: snapshot.schedule,
      validationReport: snapshot.validationReport,
      changeSummary: snapshot.changeSummary,
      requestId: snapshot.requestId,
    });
  }

  async listVersions(principal: AccessPrincipal, workspaceId: Uuid): Promise<WorkspaceVersion[]> {
    const { ctx } = await this.getAuthorizedWorkspace(principal, workspaceId, "read");
    return this.adapter.listVersions(ctx, workspaceId);
  }

  async getVersion(
    principal: AccessPrincipal,
    workspaceId: Uuid,
    versionNumber: number
  ): Promise<WorkspaceVersion> {
    const { ctx } = await this.getAuthorizedWorkspace(principal, workspaceId, "read");
    const version = await this.adapter.getVersion(ctx, workspaceId, versionNumber);
    if (!version) {
      throw new EntityNotFoundError("WorkspaceVersion", `${workspaceId}@v${versionNumber}`);
    }
    return version;
  }

  async archive(
    principal: AccessPrincipal,
    workspaceId: Uuid,
    expectedVersion: number,
    requestId?: string
  ): Promise<Workspace> {
    const { ctx } = await this.getAuthorizedWorkspace(principal, workspaceId, "write");
    const now = new Date().toISOString();
    const archived = await this.adapter.updateWorkspace(ctx, workspaceId, expectedVersion, {
      status: "ARCHIVED",
      archivedAt: now,
      now,
    });

    await this.recordAudit(
      ctx,
      "workspace.archived",
      "workspace",
      archived.id,
      archived.id,
      { archivedVersion: archived.currentVersion },
      requestId
    );

    return archived;
  }

  async delete(principal: AccessPrincipal, workspaceId: Uuid, requestId?: string): Promise<void> {
    const { ctx, workspace } = await this.getAuthorizedWorkspace(principal, workspaceId, "delete");
    await this.adapter.deleteWorkspace(ctx, workspace.id);
    await this.recordAudit(
      ctx,
      "workspace.deleted",
      "workspace",
      workspace.id,
      null,
      { deletedTitle: workspace.title, workflowKind: workspace.workflowKind },
      requestId
    );
  }

  async listAuditEvents(principal: AccessPrincipal, workspaceId?: Uuid): Promise<AuditEvent[]> {
    if (workspaceId) {
      const { ctx } = await this.getAuthorizedWorkspace(principal, workspaceId, "read");
      return this.adapter.listAuditEvents(ctx, workspaceId);
    }

    const ctx = resolveContext(principal);
    const events = await this.adapter.listAuditEvents(ctx);
    if (principal.isDemoMode && !principal.isAuthenticated) {
      const demoWorkspaces = await this.adapter.listWorkspaces(ctx);
      const demoWorkspaceIds = new Set(demoWorkspaces.filter((w) => w.isDemo).map((w) => w.id));
      return events.filter(
        (event) =>
          (event.workspaceId !== null && demoWorkspaceIds.has(event.workspaceId)) ||
          (event.workspaceId === null && event.actorId === DEMO_ACTOR_ID)
      );
    }
    if (principal.role === "owner" || principal.role === "admin" || principal.role === "auditor") {
      return events;
    }
    return events.filter((event) => event.actorId === ctx.actorId);
  }

  async saveImportProvenance(
    principal: AccessPrincipal,
    workspaceId: Uuid,
    input: {
      batch: ImportBatch;
      records: readonly ExtractionRecord[];
      requestId?: string;
    }
  ): Promise<void> {
    const { ctx } = await this.getAuthorizedWorkspace(principal, workspaceId, "write");
    const tracked: TrackedExtractionRecord[] = input.records.map((rec) => ({
      ...rec,
      correctionHistory: [],
    }));
    if (this.adapter.saveImportProvenance) {
      await this.adapter.saveImportProvenance(ctx, workspaceId, {
        batch: input.batch,
        records: tracked,
      });
    }
    await this.recordAudit(
      ctx,
      "import.uploaded",
      "import_batch",
      input.batch.id,
      workspaceId,
      {
        fileName: input.batch.fileName,
        sourceKind: input.batch.sourceKind,
        rowCount: input.batch.rowCount,
        errorCount: input.batch.errorCount,
      },
      input.requestId
    );
  }

  async getImportProvenance(
    principal: AccessPrincipal,
    workspaceId: Uuid
  ): Promise<WorkspaceImportProvenance> {
    const { ctx } = await this.getAuthorizedWorkspace(principal, workspaceId, "read");
    if (!this.adapter.getImportProvenance) {
      return { batches: [], records: [] };
    }
    return this.adapter.getImportProvenance(ctx, workspaceId);
  }

  async reviewExtractionRecord(
    principal: AccessPrincipal,
    workspaceId: Uuid,
    recordId: Uuid,
    input: {
      expectedVersion: number;
      reviewStatus: Exclude<ExtractionReviewStatus, "pending">;
      normalizedPayload?: JsonObject;
      requestId?: string;
    }
  ): Promise<{ workspace: WorkspaceWithVersion; record: TrackedExtractionRecord }> {
    const { ctx, workspace } = await this.getAuthorizedWorkspace(principal, workspaceId, "write");
    if (workspace.status === "ARCHIVED" || workspace.publishedVersion !== null) {
      throw new PublishedImmutableError(workspaceId, "modified after archive/publish");
    }
    if (workspace.currentVersion !== input.expectedVersion) {
      throw new VersionConflictError(workspaceId, input.expectedVersion, workspace.currentVersion);
    }

    const provenance = this.adapter.getImportProvenance
      ? await this.adapter.getImportProvenance(ctx, workspaceId)
      : { batches: [], records: [] };

    const target = provenance.records.find((r) => r.id === recordId);
    if (!target) {
      throw new EntityNotFoundError("ExtractionRecord", recordId);
    }

    const now = new Date().toISOString();
    const nextPayload = input.normalizedPayload ?? target.normalizedPayload;
    const historyEntry = {
      id: randomUUID(),
      recordId: target.id,
      previousStatus: target.reviewStatus,
      nextStatus: input.reviewStatus,
      previousPayload: structuredClone(target.normalizedPayload),
      nextPayload: structuredClone(nextPayload),
      correctedBy: ctx.actorId,
      correctedAt: now,
    };

    const updatedRecord: TrackedExtractionRecord = {
      ...target,
      reviewStatus: input.reviewStatus,
      normalizedPayload: nextPayload,
      correctedBy: ctx.actorId,
      correctedAt: now,
      correctionHistory: [...target.correctionHistory, historyEntry],
    };

    if (this.adapter.saveExtractionRecord) {
      await this.adapter.saveExtractionRecord(ctx, updatedRecord);
    }

    const updatedWorkspace = await this.update(principal, workspaceId, input.expectedVersion, {
      status: workspace.status,
      changeSummary: `Reviewed imported record ${recordId} (${input.reviewStatus})`,
      requestId: input.requestId,
    });

    await this.recordAudit(
      ctx,
      "import.corrected",
      "extraction_record",
      recordId,
      workspaceId,
      {
        importBatchId: target.importBatchId,
        previousStatus: target.reviewStatus,
        nextStatus: input.reviewStatus,
        fileName: target.sourceRef.fileName,
        ...(target.sourceRef.rowNumber !== undefined
          ? { rowNumber: target.sourceRef.rowNumber }
          : {}),
        ...(target.sourceRef.pageNumber !== undefined
          ? { pageNumber: target.sourceRef.pageNumber }
          : {}),
      },
      input.requestId
    );

    return {
      workspace: updatedWorkspace,
      record: updatedRecord,
    };
  }

  async markImportBatchStatus(
    principal: AccessPrincipal,
    workspaceId: Uuid,
    batchId: Uuid,
    status: ImportBatchStatus
  ): Promise<ImportBatch | null> {
    const { ctx } = await this.getAuthorizedWorkspace(principal, workspaceId, "write");
    if (!this.adapter.updateImportBatchStatus) {
      return null;
    }
    return this.adapter.updateImportBatchStatus(ctx, workspaceId, batchId, status);
  }
}

export function createWorkspaceRepository(
  adapter: PersistenceAdapter = getDefaultPersistenceAdapter()
): WorkspaceRepository {
  return new PersistenceWorkspaceRepository(adapter);
}
