/**
 * Bounded dataset import and provenance service (CP-31; extended in CP-34 / CP-42).
 */

import { createHash, randomUUID } from "node:crypto";
import type { ExtractionRecord, ImportBatch, Uuid } from "@/types";
import type { WorkspaceRepository } from "../repositories/index.ts";
import { SCHEMA_LIMITS, csvImportRequestSchema, validateWithSchema } from "../schemas.ts";
import {
  ServiceError,
  assertServerOnlyServiceContext,
  type ServiceContext,
} from "./service.types.ts";

export interface CsvImportPreviewResult {
  batch: ImportBatch;
  records: readonly ExtractionRecord[];
}

export class ImportService {
  private readonly repository: WorkspaceRepository;

  constructor(repository: WorkspaceRepository) {
    this.repository = repository;
  }

  async importCsvPreview(
    ctx: ServiceContext,
    workspaceId: Uuid,
    rawInput: unknown
  ): Promise<CsvImportPreviewResult> {
    assertServerOnlyServiceContext();
    const parsed = validateWithSchema(csvImportRequestSchema, rawInput);
    if (!parsed.ok) {
      throw new ServiceError("VALIDATION_FAILED", 422, parsed.message, parsed.details);
    }

    const { workspace } = await this.repository.getById(ctx.principal, workspaceId);
    if (workspace.currentVersion !== parsed.data.expectedVersion) {
      throw new ServiceError(
        "VERSION_CONFLICT",
        409,
        `Workspace "${workspaceId}" version conflict during import.`
      );
    }

    const lines = parsed.data.content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (lines.length < 2) {
      throw new ServiceError(
        "VALIDATION_FAILED",
        422,
        "CSV import requires a header row and at least one data row."
      );
    }

    const dataRowCount = lines.length - 1;
    if (dataRowCount > SCHEMA_LIMITS.maxImportRows) {
      throw new ServiceError(
        "FILE_TOO_LARGE",
        413,
        `CSV row count (${dataRowCount}) exceeds limit (${SCHEMA_LIMITS.maxImportRows}).`
      );
    }

    const headers = (lines[0] ?? "").split(",").map((h) => h.trim());
    const batchId = randomUUID();
    const checksumSha256 = createHash("sha256").update(parsed.data.content, "utf8").digest("hex");
    const now = new Date().toISOString();

    const records: ExtractionRecord[] = lines.slice(1).map((line, index) => {
      const cells = line.split(",").map((cell) => cell.trim());
      const payload: Record<string, string> = {};
      headers.forEach((header, colIdx) => {
        if (header) {
          payload[header] = cells[colIdx] ?? "";
        }
      });

      return {
        id: randomUUID(),
        importBatchId: batchId,
        workspaceId: workspace.id,
        recordType: workspace.workflowKind,
        sourceRef: {
          fileName: parsed.data.fileName,
          rowNumber: index + 2,
        },
        rawPayload: payload,
        normalizedPayload: payload,
        confidence: 1,
        reviewStatus: "pending",
        correctedBy: null,
        correctedAt: null,
      };
    });

    const batch: ImportBatch = {
      id: batchId,
      workspaceId: workspace.id,
      sourceKind: "csv",
      fileName: parsed.data.fileName,
      mimeType: parsed.data.mimeType,
      byteSize: Buffer.byteLength(parsed.data.content, "utf8"),
      checksumSha256,
      status: "needs_review",
      rowCount: records.length,
      errorCount: 0,
      createdBy: workspace.ownerUserId,
      createdAt: now,
    };

    return { batch, records };
  }
}
