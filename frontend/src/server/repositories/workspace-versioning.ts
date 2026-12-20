/**
 * Persistence, autosave policy, pre-generation snapshotting, and version recovery (CP-30).
 * Ensures published versions stay immutable and reloads recover the latest confirmed snapshot.
 */

import { randomUUID } from "node:crypto";
import type {
  ConstraintRule,
  InputDataset,
  PlanLifecycleState,
  SaveReason,
  Uuid,
  WorkflowInputPayload,
  WorkspacePersistenceMetadata,
  WorkspaceSavePolicy,
  WorkspaceVersion,
} from "@/types";
import { EntityNotFoundError, type AccessPrincipal } from "../adapters/index.ts";
import type { WorkspaceRepository, WorkspaceWithVersion } from "./workspace-repository.types.ts";

export const DEFAULT_AUTOSAVE_POLICY: WorkspaceSavePolicy = {
  debounceMs: 1200,
  maxPendingMs: 10000,
  snapshotBeforeGeneration: true,
  snapshotBeforeMajorEdit: true,
};

export interface SaveDraftInput {
  expectedVersion: number;
  reason?: SaveReason;
  title?: string;
  description?: string;
  inputPayload?: WorkflowInputPayload;
  constraints?: readonly ConstraintRule[];
  changeSummary?: string;
  requestId?: string;
}

export interface SaveDraftResult extends WorkspaceWithVersion {
  persistence: WorkspacePersistenceMetadata;
}

const CONFIRMED_STATES = new Set<PlanLifecycleState>([
  "READY_TO_SOLVE",
  "GENERATED",
  "VALIDATED",
  "PENDING_APPROVAL",
  "PUBLISHED",
]);

function deriveNextLifecycleState(
  currentStatus: PlanLifecycleState,
  reason: SaveReason
): PlanLifecycleState {
  if (currentStatus === "PUBLISHED" || currentStatus === "PENDING_APPROVAL") {
    return "EDITING";
  }
  if (reason === "restore") {
    return "EDITING";
  }
  if (currentStatus === "GENERATED" || currentStatus === "VALIDATED") {
    return "EDITING";
  }
  return currentStatus;
}

function findLatestConfirmedVersionNumber(versions: readonly WorkspaceVersion[]): number {
  for (let i = versions.length - 1; i >= 0; i -= 1) {
    const version = versions[i];
    if (version && CONFIRMED_STATES.has(version.lifecycleState)) {
      return version.versionNumber;
    }
  }
  return versions[versions.length - 1]?.versionNumber ?? 1;
}

export class WorkspaceVersioningManager {
  private readonly repository: WorkspaceRepository;

  constructor(repository: WorkspaceRepository) {
    this.repository = repository;
  }

  async saveDraft(
    principal: AccessPrincipal,
    workspaceId: Uuid,
    input: SaveDraftInput
  ): Promise<SaveDraftResult> {
    const current = await this.repository.getById(principal, workspaceId);
    const reason: SaveReason = input.reason ?? "autosave";
    const nextStatus = deriveNextLifecycleState(current.workspace.status, reason);

    let nextDataset: InputDataset | undefined;
    if (input.inputPayload) {
      if (input.inputPayload.workflowKind !== current.workspace.workflowKind) {
        throw new Error(
          `Workflow mismatch: expected "${current.workspace.workflowKind}", got "${input.inputPayload.workflowKind}".`
        );
      }
      nextDataset = {
        id: current.currentVersionSnapshot?.inputDataset?.id ?? randomUUID(),
        workspaceId: current.workspace.id,
        versionNumber: input.expectedVersion + 1,
        workflowKind: current.workspace.workflowKind,
        payload: input.inputPayload,
        sourceBatchIds: current.currentVersionSnapshot?.inputDataset?.sourceBatchIds ?? [],
        normalizationWarnings:
          current.currentVersionSnapshot?.inputDataset?.normalizationWarnings ?? [],
        updatedAt: new Date().toISOString(),
      };
    }

    const updated = await this.repository.update(principal, workspaceId, input.expectedVersion, {
      title: input.title,
      description: input.description,
      status: nextStatus,
      inputDataset: nextDataset,
      constraints: input.constraints,
      changeSummary:
        input.changeSummary ??
        (reason === "autosave" ? "Autosaved draft changes" : `Saved (${reason})`),
      requestId: input.requestId,
    });

    const versions = await this.repository.listVersions(principal, workspaceId);
    const lastConfirmedVersion = findLatestConfirmedVersionNumber(versions);

    return {
      ...updated,
      persistence: {
        workspaceId: updated.workspace.id,
        lastSavedVersion: updated.workspace.currentVersion,
        lastConfirmedVersion,
        lastSavedAt: updated.workspace.updatedAt,
        autosaveStatus: "saved",
        hasUnsavedChanges: false,
      },
    };
  }

  async snapshotBeforeGeneration(
    principal: AccessPrincipal,
    workspaceId: Uuid,
    expectedVersion: number,
    requestId?: string
  ): Promise<SaveDraftResult> {
    const current = await this.repository.getById(principal, workspaceId);
    const snap = await this.repository.createVersionSnapshot(
      principal,
      workspaceId,
      expectedVersion,
      {
        lifecycleState: current.workspace.status,
        changeSummary: "Pre-generation checkpoint snapshot",
        requestId,
      }
    );

    const versions = await this.repository.listVersions(principal, workspaceId);
    return {
      ...snap,
      persistence: {
        workspaceId: snap.workspace.id,
        lastSavedVersion: snap.workspace.currentVersion,
        lastConfirmedVersion: findLatestConfirmedVersionNumber(versions),
        lastSavedAt: snap.workspace.updatedAt,
        autosaveStatus: "saved",
        hasUnsavedChanges: false,
      },
    };
  }

  async recoverLatestConfirmed(
    principal: AccessPrincipal,
    workspaceId: Uuid
  ): Promise<{
    workspace: WorkspaceWithVersion["workspace"];
    latestSaved: WorkspaceVersion;
    latestConfirmed: WorkspaceVersion;
    persistence: WorkspacePersistenceMetadata;
  }> {
    const current = await this.repository.getById(principal, workspaceId);
    const versions = await this.repository.listVersions(principal, workspaceId);
    const latestSaved = current.currentVersionSnapshot ?? versions[versions.length - 1];
    if (!latestSaved) {
      throw new EntityNotFoundError("WorkspaceVersion", workspaceId);
    }

    const confirmedVersionNumber = findLatestConfirmedVersionNumber(versions);
    const latestConfirmed =
      versions.find((v) => v.versionNumber === confirmedVersionNumber) ?? latestSaved;

    return {
      workspace: current.workspace,
      latestSaved,
      latestConfirmed,
      persistence: {
        workspaceId: current.workspace.id,
        lastSavedVersion: current.workspace.currentVersion,
        lastConfirmedVersion: latestConfirmed.versionNumber,
        lastSavedAt: current.workspace.updatedAt,
        autosaveStatus: "saved",
        hasUnsavedChanges: false,
      },
    };
  }

  async restoreVersion(
    principal: AccessPrincipal,
    workspaceId: Uuid,
    expectedVersion: number,
    targetVersionNumber: number,
    reason?: string,
    requestId?: string
  ): Promise<SaveDraftResult> {
    const target = await this.repository.getVersion(principal, workspaceId, targetVersionNumber);
    const restored = await this.repository.createVersionSnapshot(
      principal,
      workspaceId,
      expectedVersion,
      {
        lifecycleState: "EDITING",
        inputDataset: target.inputDataset,
        constraints: target.constraints,
        schedule: target.schedule,
        validationReport: target.validationReport,
        changeSummary: reason ?? `Restored from version ${targetVersionNumber}`,
        requestId,
      }
    );

    const versions = await this.repository.listVersions(principal, workspaceId);
    return {
      ...restored,
      persistence: {
        workspaceId: restored.workspace.id,
        lastSavedVersion: restored.workspace.currentVersion,
        lastConfirmedVersion: findLatestConfirmedVersionNumber(versions),
        lastSavedAt: restored.workspace.updatedAt,
        autosaveStatus: "saved",
        hasUnsavedChanges: false,
      },
    };
  }
}
