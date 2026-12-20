/**
 * Local/demo persistence adapter (CP-24).
 * Supports isolated in-memory storage (tests) and atomic JSON snapshot persistence (local demo).
 * Note: Local demo store is NOT multi-user isolated; production multi-tenant isolation requires
 * authenticated ownership + PostgreSQL RLS (CP-27 / CP-73).
 */

import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { AuditEvent, Uuid, Workspace, WorkspaceVersion } from "@/types";
import {
  EntityNotFoundError,
  PublishedImmutableError,
  VersionConflictError,
  type PersistenceAdapter,
  type PersistenceHealth,
  type RepositoryContext,
  type WorkspaceCreateInput,
  type WorkspaceUpdatePatch,
} from "./persistence.types.ts";

interface LocalStoreSnapshot {
  workspaces: Workspace[];
  versions: WorkspaceVersion[];
  auditEvents: AuditEvent[];
}

export interface LocalDemoAdapterOptions {
  storageFilePath?: string;
}

function emptySnapshot(): LocalStoreSnapshot {
  return {
    workspaces: [],
    versions: [],
    auditEvents: [],
  };
}

export class LocalDemoPersistenceAdapter implements PersistenceAdapter {
  readonly provider = "local" as const;
  private readonly storageFilePath?: string;
  private state: LocalStoreSnapshot;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(options: LocalDemoAdapterOptions = {}) {
    this.storageFilePath = options.storageFilePath;
    this.state = this.loadInitialSnapshot();
  }

  private loadInitialSnapshot(): LocalStoreSnapshot {
    if (!this.storageFilePath || !fs.existsSync(this.storageFilePath)) {
      return emptySnapshot();
    }
    const raw = fs.readFileSync(this.storageFilePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<LocalStoreSnapshot>;
    return {
      workspaces: Array.isArray(parsed.workspaces) ? structuredClone(parsed.workspaces) : [],
      versions: Array.isArray(parsed.versions) ? structuredClone(parsed.versions) : [],
      auditEvents: Array.isArray(parsed.auditEvents) ? structuredClone(parsed.auditEvents) : [],
    };
  }

  private async persistSnapshot(): Promise<void> {
    if (!this.storageFilePath) {
      return;
    }
    const filePath = this.storageFilePath;
    const serialized = JSON.stringify(this.state, null, 2);

    this.writeQueue = this.writeQueue.then(async () => {
      const dir = path.dirname(filePath);
      await fs.promises.mkdir(dir, { recursive: true });
      const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
      await fs.promises.writeFile(tempPath, serialized, "utf8");
      await fs.promises.rename(tempPath, filePath);
    });

    await this.writeQueue;
  }

  async healthCheck(): Promise<PersistenceHealth> {
    return {
      provider: this.provider,
      ready: true,
      mode: this.storageFilePath ? "file" : "memory",
      multiTenantIsolated: false,
      note: "Local demo persistence adapter active; not multi-user secure.",
    };
  }

  async listWorkspaces(ctx: RepositoryContext): Promise<Workspace[]> {
    const items = this.state.workspaces
      .filter((item) => item.institutionId === ctx.institutionId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return structuredClone(items);
  }

  async getWorkspace(ctx: RepositoryContext, workspaceId: Uuid): Promise<Workspace | null> {
    const found = this.state.workspaces.find(
      (item) => item.id === workspaceId && item.institutionId === ctx.institutionId
    );
    return found ? structuredClone(found) : null;
  }

  async createWorkspace(ctx: RepositoryContext, input: WorkspaceCreateInput): Promise<Workspace> {
    const now = input.now ?? new Date().toISOString();
    const workspace: Workspace = {
      id: input.id ?? randomUUID(),
      institutionId: ctx.institutionId,
      ownerUserId: ctx.actorId,
      workflowKind: input.workflowKind,
      title: input.title,
      ...(input.description !== undefined ? { description: input.description } : {}),
      status: input.status ?? "DRAFT",
      currentVersion: 1,
      publishedVersion: null,
      isDemo: input.isDemo ?? true,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
    };

    this.state.workspaces.push(structuredClone(workspace));
    await this.persistSnapshot();
    return structuredClone(workspace);
  }

  async updateWorkspace(
    ctx: RepositoryContext,
    workspaceId: Uuid,
    expectedVersion: number,
    patch: WorkspaceUpdatePatch
  ): Promise<Workspace> {
    const index = this.state.workspaces.findIndex(
      (item) => item.id === workspaceId && item.institutionId === ctx.institutionId
    );
    if (index === -1) {
      throw new EntityNotFoundError("Workspace", workspaceId);
    }

    const current = this.state.workspaces[index];
    if (!current) {
      throw new EntityNotFoundError("Workspace", workspaceId);
    }
    if (current.currentVersion !== expectedVersion) {
      throw new VersionConflictError(workspaceId, expectedVersion, current.currentVersion);
    }

    const nextVersion =
      patch.incrementVersion === false ? current.currentVersion : current.currentVersion + 1;
    const updated: Workspace = {
      ...current,
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.publishedVersion !== undefined ? { publishedVersion: patch.publishedVersion } : {}),
      ...(patch.archivedAt !== undefined ? { archivedAt: patch.archivedAt } : {}),
      currentVersion: nextVersion,
      updatedAt: patch.now ?? new Date().toISOString(),
    };

    this.state.workspaces[index] = structuredClone(updated);
    await this.persistSnapshot();
    return structuredClone(updated);
  }

  async deleteWorkspace(ctx: RepositoryContext, workspaceId: Uuid): Promise<void> {
    const index = this.state.workspaces.findIndex(
      (item) => item.id === workspaceId && item.institutionId === ctx.institutionId
    );
    if (index === -1) {
      throw new EntityNotFoundError("Workspace", workspaceId);
    }

    const target = this.state.workspaces[index];
    if (target && (target.status === "PUBLISHED" || target.publishedVersion !== null)) {
      throw new PublishedImmutableError(workspaceId, "deleted");
    }

    this.state.workspaces.splice(index, 1);
    this.state.versions = this.state.versions.filter((v) => v.workspaceId !== workspaceId);
    await this.persistSnapshot();
  }

  async listVersions(ctx: RepositoryContext, workspaceId: Uuid): Promise<WorkspaceVersion[]> {
    const workspace = await this.getWorkspace(ctx, workspaceId);
    if (!workspace) {
      throw new EntityNotFoundError("Workspace", workspaceId);
    }
    const items = this.state.versions
      .filter((version) => version.workspaceId === workspaceId)
      .sort((a, b) => a.versionNumber - b.versionNumber);
    return structuredClone(items);
  }

  async getVersion(
    ctx: RepositoryContext,
    workspaceId: Uuid,
    versionNumber: number
  ): Promise<WorkspaceVersion | null> {
    const workspace = await this.getWorkspace(ctx, workspaceId);
    if (!workspace) {
      return null;
    }
    const found = this.state.versions.find(
      (version) => version.workspaceId === workspaceId && version.versionNumber === versionNumber
    );
    return found ? structuredClone(found) : null;
  }

  async appendVersion(
    ctx: RepositoryContext,
    version: WorkspaceVersion
  ): Promise<WorkspaceVersion> {
    const workspace = await this.getWorkspace(ctx, version.workspaceId);
    if (!workspace) {
      throw new EntityNotFoundError("Workspace", version.workspaceId);
    }

    const duplicate = this.state.versions.find(
      (item) =>
        item.workspaceId === version.workspaceId && item.versionNumber === version.versionNumber
    );
    if (duplicate) {
      throw new VersionConflictError(
        version.workspaceId,
        version.versionNumber,
        duplicate.versionNumber
      );
    }

    const stored = structuredClone(version);
    this.state.versions.push(stored);
    await this.persistSnapshot();
    return structuredClone(stored);
  }

  async appendAuditEvent(event: AuditEvent): Promise<AuditEvent> {
    const stored = structuredClone(event);
    this.state.auditEvents.push(stored);
    await this.persistSnapshot();
    return structuredClone(stored);
  }

  async listAuditEvents(ctx: RepositoryContext, workspaceId?: Uuid): Promise<AuditEvent[]> {
    const filtered = this.state.auditEvents.filter(
      (event) =>
        event.institutionId === ctx.institutionId &&
        (workspaceId === undefined || event.workspaceId === workspaceId)
    );
    return structuredClone(filtered);
  }

  async reset(): Promise<void> {
    this.state = emptySnapshot();
    if (this.storageFilePath && fs.existsSync(this.storageFilePath)) {
      await fs.promises.unlink(this.storageFilePath);
    }
  }
}
