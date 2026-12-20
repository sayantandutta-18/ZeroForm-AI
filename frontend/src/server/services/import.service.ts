/**
 * Bounded dataset import, CSV parsing, row-level validation, and provenance service (CP-34).
 */

import { createHash, randomUUID } from "node:crypto";
import type {
  ExtractionRecord,
  ImportBatch,
  NormalizationWarning,
  Uuid,
  WorkflowKind,
} from "@/types";
import type { WorkspaceRepository } from "../repositories/index.ts";
import { SCHEMA_LIMITS, csvImportRequestSchema, validateWithSchema } from "../schemas.ts";
import { normalizeCsvRow } from "./csv-normalization.ts";
import {
  assertSafeCsvCell,
  assertSafeCsvText,
  normalizeMimeType,
  sanitizeAndValidateFileName,
} from "./file-security.ts";
import {
  ServiceError,
  assertServerOnlyServiceContext,
  type ServiceContext,
} from "./service.types.ts";

export interface ImportRowError {
  rowNumber: number;
  field?: string;
  code: string;
  rawValue?: string;
  message: string;
}

export interface CsvImportPreviewResult {
  workspaceId: Uuid;
  workspaceVersion: number;
  batch: ImportBatch;
  records: readonly ExtractionRecord[];
  rowErrors: readonly ImportRowError[];
  warnings: readonly NormalizationWarning[];
}

export interface RawCsvUploadInput {
  expectedVersion: number;
  fileName: string;
  mimeType: string;
  content: string;
}

const ALLOWED_CSV_MIME_TYPES = new Set([
  "text/csv",
  "application/csv",
  "application/vnd.ms-excel",
  "text/plain",
]);

const MAX_COLUMNS = 50;
const MAX_CELL_CHARS = 1000;
const MAX_LINE_SCANS = SCHEMA_LIMITS.maxImportRows * 2 + 100;

function normalizeHeaderKey(header: string): string {
  return header
    .trim()
    .replace(/^\uFEFF/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function parseCsvRows(content: string): string[][] {
  assertSafeCsvText(content);

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;
  let lineNumber = 1;

  const commitCell = () => {
    if (currentRow.length >= MAX_COLUMNS) {
      throw new ServiceError(
        "VALIDATION_FAILED",
        422,
        `CSV line ${lineNumber} exceeds maximum of ${MAX_COLUMNS} columns.`
      );
    }
    const trimmed = currentCell.trim();
    if (trimmed.length > 0) {
      assertSafeCsvCell(trimmed, lineNumber);
    }
    currentRow.push(trimmed);
    currentCell = "";
  };

  const commitRow = () => {
    commitCell();
    if (currentRow.some((cell) => cell.length > 0)) {
      if (rows.length >= SCHEMA_LIMITS.maxImportRows + 1) {
        throw new ServiceError(
          "FILE_TOO_LARGE",
          413,
          `CSV row count exceeds limit (${SCHEMA_LIMITS.maxImportRows}).`
        );
      }
      rows.push(currentRow);
    }
    currentRow = [];
  };

  for (let i = 0; i < content.length; i += 1) {
    const ch = content[i];
    const next = content[i + 1];

    if (inQuotes) {
      if (ch === '"') {
        if (next === '"') {
          if (currentCell.length >= MAX_CELL_CHARS) {
            throw new ServiceError(
              "VALIDATION_FAILED",
              422,
              `CSV cell on line ${lineNumber} exceeds ${MAX_CELL_CHARS} characters.`
            );
          }
          currentCell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === "\n") {
          lineNumber += 1;
          if (lineNumber > MAX_LINE_SCANS) {
            throw new ServiceError(
              "VALIDATION_FAILED",
              422,
              `CSV exceeds maximum of ${MAX_LINE_SCANS} lines.`
            );
          }
        }
        if (currentCell.length >= MAX_CELL_CHARS) {
          throw new ServiceError(
            "VALIDATION_FAILED",
            422,
            `CSV cell on line ${lineNumber} exceeds ${MAX_CELL_CHARS} characters.`
          );
        }
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      if (currentCell.length > 0) {
        throw new ServiceError(
          "VALIDATION_FAILED",
          422,
          `Malformed CSV quote on line ${lineNumber}.`
        );
      }
      inQuotes = true;
      continue;
    }

    if (ch === ",") {
      commitCell();
      continue;
    }

    if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && next === "\n") {
        i += 1;
      }
      commitRow();
      lineNumber += 1;
      if (lineNumber > MAX_LINE_SCANS) {
        throw new ServiceError(
          "VALIDATION_FAILED",
          422,
          `CSV exceeds maximum of ${MAX_LINE_SCANS} lines.`
        );
      }
      continue;
    }

    if (currentCell.length >= MAX_CELL_CHARS) {
      throw new ServiceError(
        "VALIDATION_FAILED",
        422,
        `CSV cell on line ${lineNumber} exceeds ${MAX_CELL_CHARS} characters.`
      );
    }
    currentCell += ch;
  }

  if (inQuotes) {
    throw new ServiceError(
      "VALIDATION_FAILED",
      422,
      `Malformed CSV: unterminated quoted field starting before line ${lineNumber}.`
    );
  }

  commitRow();
  return rows;
}

const REQUIRED_FIELDS_BY_WORKFLOW: Record<WorkflowKind, readonly string[]> = {
  "course-planner": ["code", "title", "credits"],
  "student-arrangement": ["student_number", "display_name"],
  "exam-seating": ["candidate_number", "course_code"],
  "teacher-schedule": ["faculty_code", "display_name"],
};

function validateNormalizedRow(
  workflowKind: WorkflowKind,
  rowNumber: number,
  normalizedPayload: Record<string, string>
): ImportRowError[] {
  const errors: ImportRowError[] = [];
  const requiredFields = REQUIRED_FIELDS_BY_WORKFLOW[workflowKind];

  for (const field of requiredFields) {
    const val = normalizedPayload[field];
    if (!val || val.trim().length === 0) {
      errors.push({
        rowNumber,
        field,
        code: "MISSING_REQUIRED_FIELD",
        message: `Row ${rowNumber}: missing required column "${field}".`,
      });
    }
  }

  if (workflowKind === "course-planner" && normalizedPayload.credits) {
    const creditsNum = Number(normalizedPayload.credits);
    if (!Number.isFinite(creditsNum) || creditsNum < 0 || creditsNum > 24) {
      errors.push({
        rowNumber,
        field: "credits",
        code: "INVALID_CREDIT_VALUE",
        rawValue: normalizedPayload.credits,
        message: `Row ${rowNumber}: credits "${normalizedPayload.credits}" must be between 0 and 24.`,
      });
    }
  }

  return errors;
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

    let preparedInput: unknown = rawInput;
    if (typeof rawInput === "object" && rawInput !== null) {
      const candidate = rawInput as Partial<RawCsvUploadInput>;
      const safeFileName =
        typeof candidate.fileName === "string"
          ? sanitizeAndValidateFileName(candidate.fileName, [".csv"])
          : candidate.fileName;

      let effectiveMime = candidate.mimeType;
      if (typeof candidate.mimeType === "string") {
        const baseMime = normalizeMimeType(candidate.mimeType);
        if (!ALLOWED_CSV_MIME_TYPES.has(baseMime)) {
          throw new ServiceError(
            "UNSUPPORTED_MEDIA_TYPE",
            415,
            `Unsupported media type "${candidate.mimeType}". Expected text/csv.`
          );
        }
        effectiveMime = baseMime === "application/vnd.ms-excel" ? "text/csv" : baseMime;
      }

      if (
        typeof candidate.content === "string" &&
        Buffer.byteLength(candidate.content, "utf8") > SCHEMA_LIMITS.maxCsvBytes
      ) {
        throw new ServiceError(
          "FILE_TOO_LARGE",
          413,
          `CSV file exceeds maximum allowed size of ${SCHEMA_LIMITS.maxCsvBytes} bytes.`
        );
      }

      preparedInput = {
        ...candidate,
        ...(safeFileName !== undefined ? { fileName: safeFileName } : {}),
        ...(effectiveMime !== undefined ? { mimeType: effectiveMime } : {}),
      };
    }

    const parsed = validateWithSchema(csvImportRequestSchema, preparedInput);
    if (!parsed.ok) {
      throw new ServiceError("VALIDATION_FAILED", 422, parsed.message, parsed.details);
    }

    const { workspace } = await this.repository.getById(ctx.principal, workspaceId, "write");
    if (workspace.currentVersion !== parsed.data.expectedVersion) {
      throw new ServiceError(
        "VERSION_CONFLICT",
        409,
        `Workspace "${workspaceId}" version conflict during import.`
      );
    }

    const rows = parseCsvRows(parsed.data.content);
    if (rows.length < 2) {
      throw new ServiceError(
        "VALIDATION_FAILED",
        422,
        "CSV import requires a header row and at least one data row."
      );
    }

    const dataRowCount = rows.length - 1;
    if (dataRowCount > SCHEMA_LIMITS.maxImportRows) {
      throw new ServiceError(
        "FILE_TOO_LARGE",
        413,
        `CSV row count (${dataRowCount}) exceeds limit (${SCHEMA_LIMITS.maxImportRows}).`
      );
    }

    const rawHeaders = rows[0] ?? [];
    const normalizedHeaders = rawHeaders.map(normalizeHeaderKey);
    if (normalizedHeaders.some((h) => h.length === 0)) {
      throw new ServiceError("VALIDATION_FAILED", 422, "CSV header row contains an empty column.");
    }
    if (new Set(normalizedHeaders).size !== normalizedHeaders.length) {
      throw new ServiceError(
        "VALIDATION_FAILED",
        422,
        "CSV header row contains duplicate column names."
      );
    }

    const batchId = randomUUID();
    const checksumSha256 = createHash("sha256").update(parsed.data.content, "utf8").digest("hex");
    const now = new Date().toISOString();

    const records: ExtractionRecord[] = [];
    const rowErrors: ImportRowError[] = [];
    const warnings: NormalizationWarning[] = [];

    for (let idx = 1; idx < rows.length; idx += 1) {
      const cells = rows[idx] ?? [];
      const rowNumber = idx + 1;

      if (cells.length !== normalizedHeaders.length) {
        rowErrors.push({
          rowNumber,
          code: "COLUMN_COUNT_MISMATCH",
          message: `Row ${rowNumber}: expected ${normalizedHeaders.length} column(s), found ${cells.length}.`,
        });
      }

      const sourceRef = {
        fileName: parsed.data.fileName,
        rowNumber,
      };
      const normalized = normalizeCsvRow({
        rawHeaders,
        normalizedHeaders,
        cells,
        rowNumber,
        sourceRef,
      });

      const specificErrors = validateNormalizedRow(
        workspace.workflowKind,
        rowNumber,
        normalized.normalizedPayload
      );
      rowErrors.push(...normalized.errors, ...specificErrors);
      warnings.push(...normalized.warnings);

      const hasRowError =
        cells.length !== normalizedHeaders.length ||
        normalized.errors.length > 0 ||
        specificErrors.length > 0;

      records.push({
        id: randomUUID(),
        importBatchId: batchId,
        workspaceId: workspace.id,
        recordType: workspace.workflowKind,
        sourceRef,
        rawPayload: normalized.rawPayload,
        normalizedPayload: normalized.normalizedPayload,
        confidence: hasRowError ? 0.5 : 1,
        reviewStatus: hasRowError ? "rejected" : "pending",
        correctedBy: null,
        correctedAt: null,
      });
    }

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
      errorCount: rowErrors.length,
      createdBy: workspace.ownerUserId,
      createdAt: now,
    };

    const updated = await this.repository.update(
      ctx.principal,
      workspace.id,
      parsed.data.expectedVersion,
      {
        status: "NEEDS_REVIEW",
        changeSummary: `Imported CSV "${parsed.data.fileName}" (${records.length} rows, ${rowErrors.length} errors)`,
        requestId: ctx.requestId,
      }
    );

    if (this.repository.saveImportProvenance) {
      await this.repository.saveImportProvenance(ctx.principal, workspace.id, {
        batch,
        records,
        requestId: ctx.requestId,
      });
    }

    return {
      workspaceId: updated.workspace.id,
      workspaceVersion: updated.workspace.currentVersion,
      batch,
      records,
      rowErrors,
      warnings,
    };
  }
}
