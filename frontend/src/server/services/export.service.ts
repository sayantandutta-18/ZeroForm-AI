/**
 * Deterministic version-bound export service (CP-31; extended in CP-39).
 */

import { createHash } from "node:crypto";
import type { Uuid, WorkflowKind } from "@/types";
import type { WorkspaceRepository } from "../repositories/index.ts";
import { createExportRequestSchema, validateWithSchema } from "../schemas.ts";
import {
  buildTabularExportModel,
  renderCsv,
  renderIcsCalendar,
  renderPrintHtml,
} from "./export-formatters.ts";
import {
  ServiceError,
  assertServerOnlyServiceContext,
  type ServiceContext,
} from "./service.types.ts";

export interface GeneratedExportArtifact {
  workspaceId: Uuid;
  versionNumber: number;
  workflowKind: WorkflowKind;
  format: "csv" | "ics" | "print";
  fileName: string;
  mimeType: string;
  rowCount: number;
  checksumSha256: string;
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

    const validationReport = currentVersionSnapshot?.validationReport ?? null;
    if (!schedule.hardConstraintsPassed || (validationReport && !validationReport.isValid)) {
      throw new ServiceError(
        "CONSTRAINT_VIOLATION",
        422,
        "Cannot export a schedule with unresolved hard constraint violations."
      );
    }

    const versionNumber = workspace.currentVersion;
    const versionTag = `v${versionNumber}`;
    const inputPayload = currentVersionSnapshot?.inputDataset?.payload ?? null;
    const table = buildTabularExportModel(versionNumber, inputPayload, schedule);

    let fileName: string;
    let mimeType: string;
    let content: string;

    if (parsed.data.format === "csv") {
      fileName = `${workspace.workflowKind}-${versionTag}.csv`;
      mimeType = "text/csv; charset=utf-8";
      content = renderCsv(table.headers, table.rows);
    } else if (parsed.data.format === "print") {
      fileName = `${workspace.workflowKind}-${versionTag}.html`;
      mimeType = "text/html; charset=utf-8";
      content = renderPrintHtml({
        workspace,
        versionNumber,
        schedule,
        validationReport,
        table,
      });
    } else {
      fileName = `${workspace.workflowKind}-${versionTag}.ics`;
      mimeType = "text/calendar; charset=utf-8";
      content = renderIcsCalendar({
        workspace,
        versionNumber,
        inputPayload,
        schedule,
      });
    }

    const checksumSha256 = createHash("sha256").update(content, "utf8").digest("hex");

    return {
      workspaceId: workspace.id,
      versionNumber,
      workflowKind: workspace.workflowKind,
      format: parsed.data.format,
      fileName,
      mimeType,
      rowCount: table.rows.length,
      checksumSha256,
      content,
    };
  }
}
