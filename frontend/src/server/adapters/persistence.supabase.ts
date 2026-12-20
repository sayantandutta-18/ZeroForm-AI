/**
 * Supabase PostgreSQL persistence adapter boundary (CP-24).
 * Validates configuration without exposing secrets; SQL query execution is wired in CP-25–CP-28.
 */

import type { AuditEvent, Uuid, Workspace, WorkspaceVersion } from "@/types";
import {
  PersistenceUnavailableError,
  type PersistenceAdapter,
  type PersistenceHealth,
  type RepositoryContext,
  type WorkspaceCreateInput,
  type WorkspaceUpdatePatch,
} from "./persistence.types.ts";

export interface SupabaseAdapterConfig {
  databaseUrl?: string;
  supabaseUrl?: string;
  supabaseServiceRoleKey?: string;
}

export class SupabasePersistenceAdapter implements PersistenceAdapter {
  readonly provider = "supabase" as const;
  private readonly isConfigured: boolean;

  constructor(config: SupabaseAdapterConfig) {
    this.isConfigured = Boolean(
      config.databaseUrl?.trim() &&
      config.supabaseUrl?.trim() &&
      config.supabaseServiceRoleKey?.trim()
    );
  }

  private notReadyError(): PersistenceUnavailableError {
    if (!this.isConfigured) {
      return new PersistenceUnavailableError(
        "Supabase persistence is not configured; check server environment variables."
      );
    }
    return new PersistenceUnavailableError(
      "Supabase PostgreSQL adapter awaits schema migrations (CP-25) and repository SQL bindings (CP-28)."
    );
  }

  async healthCheck(): Promise<PersistenceHealth> {
    return {
      provider: this.provider,
      ready: false,
      mode: "remote",
      multiTenantIsolated: this.isConfigured,
      note: this.isConfigured
        ? "Credentials present; awaiting relational schema migrations (CP-25)."
        : "Missing required Supabase credentials.",
    };
  }

  async listWorkspaces(_ctx: RepositoryContext): Promise<Workspace[]> {
    throw this.notReadyError();
  }

  async getWorkspace(_ctx: RepositoryContext, _workspaceId: Uuid): Promise<Workspace | null> {
    throw this.notReadyError();
  }

  async createWorkspace(_ctx: RepositoryContext, _input: WorkspaceCreateInput): Promise<Workspace> {
    throw this.notReadyError();
  }

  async updateWorkspace(
    _ctx: RepositoryContext,
    _workspaceId: Uuid,
    _expectedVersion: number,
    _patch: WorkspaceUpdatePatch
  ): Promise<Workspace> {
    throw this.notReadyError();
  }

  async deleteWorkspace(_ctx: RepositoryContext, _workspaceId: Uuid): Promise<void> {
    throw this.notReadyError();
  }

  async listVersions(_ctx: RepositoryContext, _workspaceId: Uuid): Promise<WorkspaceVersion[]> {
    throw this.notReadyError();
  }

  async getVersion(
    _ctx: RepositoryContext,
    _workspaceId: Uuid,
    _versionNumber: number
  ): Promise<WorkspaceVersion | null> {
    throw this.notReadyError();
  }

  async appendVersion(
    _ctx: RepositoryContext,
    _version: WorkspaceVersion
  ): Promise<WorkspaceVersion> {
    throw this.notReadyError();
  }

  async appendAuditEvent(_event: AuditEvent): Promise<AuditEvent> {
    throw this.notReadyError();
  }

  async listAuditEvents(_ctx: RepositoryContext, _workspaceId?: Uuid): Promise<AuditEvent[]> {
    throw this.notReadyError();
  }

  async reset(): Promise<void> {
    throw this.notReadyError();
  }
}
