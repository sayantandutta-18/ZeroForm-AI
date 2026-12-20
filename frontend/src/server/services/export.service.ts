/**
 * Deterministic version-bound export service (CP-31; extended in CP-39).
 */

import type { Uuid } from "@/types";
import type { WorkspaceRepository } from "../repositories/index.ts";
import { createExportRequestSchema, validateWithSchema } from "../schemas.ts";
import {
  ServiceError,
  assertServerOnlyServiceContext,
  type ServiceContext,
} from "./service.types.ts";

export interface GeneratedExportArtifact {
  workspaceId: Uuid;
  versionNumber: number;
  format: "csv" | "ics" | "print";
  fileName: string;
  mimeType: string;
  content: string;
}

export class ExportService {
  private readonly repository: WorkspaceRepository;

  constructor(repository: WorkspaceRepository) {
    this.repository = repository;
  }

  async exportWorkspace(
    ctx: ServiceContext,
    workspaceId: Uuid,
    rawInput: unknown
  ): Promise<GeneratedExportArtifact> {
    assertServerOnlyServiceContext();
    const parsed = validateWithSchema(createExportRequestSchema, rawInput);
    if (!parsed.ok) {
      throw new ServiceError("VALIDATION_FAILED", 422, parsed.message, parsed.details);
    }

    const { workspace, currentVersionSnapshot } = await this.repository.getById(
      ctx.principal,
      workspaceId
    );
    if (workspace.currentVersion !== parsed.data.expectedVersion) {
      throw new ServiceError(
        "VERSION_CONFLICT",
        409,
        `Export version mismatch: workspace is at v${workspace.currentVersion}.`
      );
    }

    const schedule = currentVersionSnapshot?.schedule;
    if (!schedule) {
      throw new ServiceError(
        "VALIDATION_FAILED",
        422,
        "Cannot export a workspace without a generated schedule."
      );
    }

    const versionTag = `v${workspace.currentVersion}`;
    if (parsed.data.format === "csv") {
      const header = "assignmentId,entityType,entityId,resourceId,slotId,isLocked";
      const rows = schedule.assignments.map((a) =>
        [a.id, a.entityType, a.entityId, a.resourceId, a.slotId ?? "", String(a.isLocked)].join(",")
      );
      return {
        workspaceId: workspace.id,
        versionNumber: workspace.currentVersion,
        format: "csv",
        fileName: `${workspace.workflowKind}-${versionTag}.csv`,
        mimeType: "text/csv; charset=utf-8",
        content: [header, ...rows].join("\n"),
      };
    }

    return {
      workspaceId: workspace.id,
      versionNumber: workspace.currentVersion,
      format: parsed.data.format,
      fileName: `${workspace.workflowKind}-${versionTag}.${parsed.data.format === "ics" ? "ics" : "txt"}`,
      mimeType:
        parsed.data.format === "ics" ? "text/calendar; charset=utf-8" : "text/plain; charset=utf-8",
      content: `${workspace.title} (${versionTag}) — ${schedule.assignments.length} assignment(s)`,
    };
  }
}
