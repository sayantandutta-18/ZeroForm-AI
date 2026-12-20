/**
 * Bounded PDF/image document extraction service with magic-byte validation,
 * provenance/confidence tagging, and graceful AI-unavailable fallback (CP-36).
 */

import { createHash, randomUUID } from "node:crypto";
import type { ExtractionRecord, ImportBatch, Uuid } from "@/types";
import type { WorkspaceRepository } from "../repositories/index.ts";
import { SCHEMA_LIMITS } from "../schemas.ts";
import { isAiUnavailableError } from "./ai-fallback.ts";
import { DEFAULT_AI_TIMEOUT_MS, runWithTimeout } from "./runtime-guards.ts";
import {
  ServiceError,
  assertServerOnlyServiceContext,
  type DocumentExtractorPort,
  type ServiceContext,
} from "./service.types.ts";

export const LOW_CONFIDENCE_THRESHOLD = 0.7;

export interface DocumentExtractionUploadInput {
  expectedVersion: number;
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
}

export type DocumentExtractionStatus = "extracted" | "needs_review" | "ai_unavailable_fallback";

export interface DocumentExtractionResult {
  workspaceId: Uuid;
  workspaceVersion: number;
  extractionStatus: DocumentExtractionStatus;
  usedAiProvider: boolean;
  providerName: string | null;
  fallbackAvailable: true;
  fallbackReason?: string;
  lowConfidenceCount: number;
  batch: ImportBatch;
  records: readonly (ExtractionRecord & {
    requiresReview: boolean;
    lowConfidenceFields?: readonly string[];
  })[];
}

const SUPPORTED_EXTENSIONS: Record<string, readonly string[]> = {
  ".pdf": ["application/pdf"],
  ".png": ["image/png"],
  ".jpg": ["image/jpeg"],
  ".jpeg": ["image/jpeg"],
  ".webp": ["image/webp"],
};

function getLowerExtension(fileName: string): string {
  const dotIndex = fileName.lastIndexOf(".");
  return dotIndex >= 0 ? fileName.slice(dotIndex).toLowerCase() : "";
}

function hasValidMagicSignature(mimeType: string, bytes: Uint8Array): boolean {
  if (mimeType === "application/pdf") {
    return (
      bytes.length >= 5 &&
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46 &&
      bytes[4] === 0x2d
    );
  }
  if (mimeType === "image/png") {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (mimeType === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === "image/webp") {
    return (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  return false;
}

export class DocumentExtractionService {
  private readonly repository: WorkspaceRepository;
  private readonly extractorPort?: DocumentExtractorPort;
  private readonly aiTimeoutMs: number;

  constructor(
    repository: WorkspaceRepository,
    extractorPort?: DocumentExtractorPort,
    aiTimeoutMs: number = DEFAULT_AI_TIMEOUT_MS
  ) {
    this.repository = repository;
    this.extractorPort = extractorPort;
    this.aiTimeoutMs = aiTimeoutMs;
  }

  async extractDocument(
    ctx: ServiceContext,
    workspaceId: Uuid,
    input: DocumentExtractionUploadInput
  ): Promise<DocumentExtractionResult> {
    assertServerOnlyServiceContext();

    const ext = getLowerExtension(input.fileName);
    const allowedMimes = SUPPORTED_EXTENSIONS[ext];
    const normalizedMime = input.mimeType.trim().toLowerCase();

    if (!allowedMimes || !allowedMimes.includes(normalizedMime)) {
      throw new ServiceError(
        "UNSUPPORTED_MEDIA_TYPE",
        415,
        "Unsupported document type. Supported formats: PDF, PNG, JPEG, and WEBP."
      );
    }

    if (input.bytes.byteLength === 0) {
      throw new ServiceError("VALIDATION_FAILED", 422, "Uploaded document cannot be empty.");
    }

    if (input.bytes.byteLength > SCHEMA_LIMITS.maxDocumentBytes) {
      throw new ServiceError(
        "FILE_TOO_LARGE",
        413,
        `Document exceeds maximum allowed size of ${SCHEMA_LIMITS.maxDocumentBytes} bytes.`
      );
    }

    if (!hasValidMagicSignature(normalizedMime, input.bytes)) {
      throw new ServiceError(
        "VALIDATION_FAILED",
        422,
        `Document "${input.fileName}" failed integrity check and appears corrupted or mismatched.`,
        [
          {
            field: "file",
            ruleCode: "CORRUPTED_DOCUMENT",
            reason: "Binary signature does not match declared PDF or image format.",
          },
        ]
      );
    }

    const { workspace } = await this.repository.getById(ctx.principal, workspaceId, "write");
    if (workspace.currentVersion !== input.expectedVersion) {
      throw new ServiceError(
        "VERSION_CONFLICT",
        409,
        `Workspace "${workspaceId}" version conflict during document extraction.`
      );
    }

    const batchId = randomUUID();
    const checksumSha256 = createHash("sha256").update(input.bytes).digest("hex");
    const now = new Date().toISOString();
    const sourceKind = normalizedMime === "application/pdf" ? "pdf" : "image";

    const buildUnavailableFallback = (reason: string): DocumentExtractionResult => ({
      workspaceId: workspace.id,
      workspaceVersion: workspace.currentVersion,
      extractionStatus: "ai_unavailable_fallback",
      usedAiProvider: false,
      providerName: null,
      fallbackAvailable: true,
      fallbackReason: reason,
      lowConfidenceCount: 0,
      batch: {
        id: batchId,
        workspaceId: workspace.id,
        sourceKind,
        fileName: input.fileName,
        mimeType: normalizedMime,
        byteSize: input.bytes.byteLength,
        checksumSha256,
        status: "needs_review",
        rowCount: 0,
        errorCount: 0,
        createdBy: workspace.ownerUserId,
        createdAt: now,
      },
      records: [],
    });

    if (!this.extractorPort) {
      return buildUnavailableFallback(
        "AI document extraction provider is not configured; use CSV import or manual entry instead."
      );
    }

    const extractor = this.extractorPort;
    let extracted: Awaited<ReturnType<DocumentExtractorPort["extractDocument"]>>;
    try {
      extracted = await runWithTimeout(
        () =>
          extractor.extractDocument({
            workspaceId: workspace.id,
            workflowKind: workspace.workflowKind,
            fileName: input.fileName,
            mimeType: normalizedMime,
            bytes: input.bytes,
          }),
        this.aiTimeoutMs,
        `Document extraction timed out after ${this.aiTimeoutMs}ms.`
      );
    } catch (error) {
      if (isAiUnavailableError(error)) {
        return buildUnavailableFallback(
          "AI document extraction is currently unavailable; continue using CSV import, sample templates, or manual entry."
        );
      }
      throw error;
    }

    if (!Array.isArray(extracted?.records)) {
      throw new ServiceError(
        "AI_PROVIDER_ERROR",
        502,
        "Document extractor returned malformed output: 'records' array is required."
      );
    }

    const boundedRecords = extracted.records
      .slice(0, SCHEMA_LIMITS.maxImportRows)
      .map((item, idx) => {
        if (
          !item ||
          typeof item !== "object" ||
          typeof item.confidence !== "number" ||
          !Number.isFinite(item.confidence) ||
          !item.rawPayload ||
          typeof item.rawPayload !== "object" ||
          Array.isArray(item.rawPayload) ||
          !item.normalizedPayload ||
          typeof item.normalizedPayload !== "object" ||
          Array.isArray(item.normalizedPayload) ||
          (item.recordType && item.recordType !== workspace.workflowKind)
        ) {
          throw new ServiceError(
            "AI_PROVIDER_ERROR",
            502,
            `Extracted record #${idx + 1} failed structural integrity checks and was rejected.`
          );
        }

        const clampedConfidence = Math.max(0, Math.min(1, item.confidence));
        const lowConfidenceFields = item.lowConfidenceFields ?? [];
        const requiresReview =
          clampedConfidence < LOW_CONFIDENCE_THRESHOLD || lowConfidenceFields.length > 0;
        return {
          id: randomUUID(),
          importBatchId: batchId,
          workspaceId: workspace.id,
          recordType: item.recordType || workspace.workflowKind,
          sourceRef: {
            fileName: input.fileName,
            ...(item.pageNumber !== undefined ? { pageNumber: item.pageNumber } : {}),
          },
          rawPayload: item.rawPayload,
          normalizedPayload: item.normalizedPayload,
          confidence: clampedConfidence,
          reviewStatus: "pending" as const,
          correctedBy: null,
          correctedAt: null,
          requiresReview,
          ...(lowConfidenceFields.length > 0 ? { lowConfidenceFields } : {}),
        };
      });

    const lowConfidenceCount = boundedRecords.filter((record) => record.requiresReview).length;
    const batch: ImportBatch = {
      id: batchId,
      workspaceId: workspace.id,
      sourceKind,
      fileName: input.fileName,
      mimeType: normalizedMime,
      byteSize: input.bytes.byteLength,
      checksumSha256,
      status: "needs_review",
      rowCount: boundedRecords.length,
      errorCount: lowConfidenceCount,
      createdBy: workspace.ownerUserId,
      createdAt: now,
    };

    const updated = await this.repository.update(
      ctx.principal,
      workspace.id,
      input.expectedVersion,
      {
        status: "NEEDS_REVIEW",
        changeSummary: `Extracted ${boundedRecords.length} record(s) from "${input.fileName}"`,
        requestId: ctx.requestId,
      }
    );

    if (this.repository.saveImportProvenance) {
      await this.repository.saveImportProvenance(ctx.principal, workspace.id, {
        batch,
        records: boundedRecords,
        requestId: ctx.requestId,
      });
    }

    return {
      workspaceId: updated.workspace.id,
      workspaceVersion: updated.workspace.currentVersion,
      extractionStatus:
        lowConfidenceCount > 0 || boundedRecords.length === 0 ? "needs_review" : "extracted",
      usedAiProvider: true,
      providerName: this.extractorPort.providerName,
      fallbackAvailable: true,
      lowConfidenceCount,
      batch,
      records: boundedRecords,
    };
  }
}
