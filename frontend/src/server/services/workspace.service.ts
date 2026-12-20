/**
 * Workspace CRUD, seed bootstrap, autosave, and version-recovery service (CP-31).
 */

import type { Uuid, Workspace, WorkspaceSummary, WorkspaceVersion } from "@/types";
import {
  WorkspaceVersioningManager,
  type SaveDraftResult,
  type WorkspaceListFilter,
  type WorkspaceRepository,
  type WorkspaceWithVersion,
} from "../repositories/index.ts";
import {
  autosaveWorkspaceRequestSchema,
  createWorkspaceRequestSchema,
  restoreWorkspaceVersionRequestSchema,
  validateWithSchema,
} from "../schemas.ts";
import { getWorkflowSeedPreset } from "../seeds/index.ts";
import {
  ServiceError,
  assertServerOnlyServiceContext,
  type ServiceContext,
} from "./service.types.ts";

export class WorkspaceService {
  private readonly repository: WorkspaceRepository;
  private readonly versioning: WorkspaceVersioningManager;

  constructor(repository: WorkspaceRepository) {
    this.repository = repository;
    this.versioning = new WorkspaceVersioningManager(repository);
  }

  async listWorkspaces(
    ctx: ServiceContext,
    filter?: WorkspaceListFilter
  ): Promise<WorkspaceSummary[]> {
    assertServerOnlyServiceContext();
    return this.repository.list(ctx.principal, filter);
  }

  async getWorkspace(ctx: ServiceContext, workspaceId: Uuid): Promise<WorkspaceWithVersion> {
    assertServerOnlyServiceContext();
    return this.repository.getById(ctx.principal, workspaceId);
  }

  async createWorkspace(ctx: ServiceContext, rawInput: unknown): Promise<WorkspaceWithVersion> {
    assertServerOnlyServiceContext();
    const parsed = validateWithSchema(createWorkspaceRequestSchema, rawInput);
    if (!parsed.ok) {
      throw new ServiceError("VALIDATION_FAILED", 422, parsed.message, parsed.details);
    }

    const dto = parsed.data;
    if (!dto.loadDemoSeed) {
      return this.repository.create(ctx.principal, {
        workflowKind: dto.workflowKind,
        title: dto.title,
        description: dto.description,
        requestId: ctx.requestId,
      });
    }

    const seed = getWorkflowSeedPreset(dto.workflowKind, "standard");
    const created = await this.repository.create(ctx.principal, {
      workflowKind: dto.workflowKind,
      title: dto.title,
      description: dto.description ?? seed.description,
      initialConstraints: seed.constraints,
      changeSummary: "Created workspace with synthetic demo seed",
      requestId: ctx.requestId,
    });

    return this.versioning.saveDraft(ctx.principal, created.workspace.id, {
      expectedVersion: created.workspace.currentVersion,
      reason: "manual_save",
      inputPayload: seed.inputPayload,
      changeSummary: "Loaded synthetic seed dataset",
      requestId: ctx.requestId,
    });
  }

  async saveDraft(
    ctx: ServiceContext,
    workspaceId: Uuid,
    rawInput: unknown
  ): Promise<SaveDraftResult> {
    assertServerOnlyServiceContext();
    const parsed = validateWithSchema(autosaveWorkspaceRequestSchema, rawInput);
    if (!parsed.ok) {
      throw new ServiceError("VALIDATION_FAILED", 422, parsed.message, parsed.details);
    }

    return this.versioning.saveDraft(ctx.principal, workspaceId, {
      ...parsed.data,
      requestId: ctx.requestId,
    });
  }

  async listVersions(ctx: ServiceContext, workspaceId: Uuid): Promise<WorkspaceVersion[]> {
    assertServerOnlyServiceContext();
    return this.repository.listVersions(ctx.principal, workspaceId);
  }

  async restoreVersion(
    ctx: ServiceContext,
    workspaceId: Uuid,
    rawInput: unknown
  ): Promise<SaveDraftResult> {
    assertServerOnlyServiceContext();
    const parsed = validateWithSchema(restoreWorkspaceVersionRequestSchema, rawInput);
    if (!parsed.ok) {
      throw new ServiceError("VALIDATION_FAILED", 422, parsed.message, parsed.details);
    }

    return this.versioning.restoreVersion(
      ctx.principal,
      workspaceId,
      parsed.data.expectedVersion,
      parsed.data.targetVersionNumber,
      parsed.data.reason,
      ctx.requestId
    );
  }

  async archiveWorkspace(
    ctx: ServiceContext,
    workspaceId: Uuid,
    expectedVersion: number
  ): Promise<Workspace> {
    assertServerOnlyServiceContext();
    return this.repository.archive(ctx.principal, workspaceId, expectedVersion, ctx.requestId);
  }

  async deleteWorkspace(ctx: ServiceContext, workspaceId: Uuid): Promise<void> {
    assertServerOnlyServiceContext();
    await this.repository.delete(ctx.principal, workspaceId, ctx.requestId);
  }
}
