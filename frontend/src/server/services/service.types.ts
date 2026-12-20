/**
 * Shared server-only service context, port interfaces, and typed errors (CP-31).
 */

import type {
  ApiErrorCode,
  ApiErrorDetail,
  ConstraintRule,
  GeneratedSchedule,
  InputDataset,
  JsonObject,
  Uuid,
  ValidationReport,
  WorkflowKind,
  Workspace,
} from "@/types";
import {
  AccessControlError,
  AiProviderError,
  PersistenceError,
  type AccessPrincipal,
} from "../adapters/index.ts";

export interface ServiceContext {
  principal: AccessPrincipal;
  requestId: string;
}

export class ServiceError extends Error {
  readonly code: ApiErrorCode;
  readonly statusCode: number;
  readonly details?: readonly ApiErrorDetail[];
  readonly headers?: Readonly<Record<string, string>>;

  constructor(
    code: ApiErrorCode,
    statusCode: number,
    message: string,
    details?: readonly ApiErrorDetail[],
    headers?: Readonly<Record<string, string>>
  ) {
    super(message);
    this.name = "ServiceError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
    this.headers = headers;
  }
}

export function assertServerOnlyServiceContext(): void {
  if (typeof window !== "undefined") {
    throw new ServiceError(
      "FORBIDDEN",
      403,
      "Server service modules cannot be executed in a browser environment."
    );
  }
}

export function mapDomainErrorToServiceError(error: unknown): ServiceError {
  if (error instanceof ServiceError) {
    return error;
  }
  if (error instanceof AccessControlError) {
    return new ServiceError(error.code, error.statusCode, error.message);
  }
  if (error instanceof AiProviderError) {
    const code: ApiErrorCode =
      error.code === "AI_RATE_LIMITED"
        ? "RATE_LIMITED"
        : error.code === "AI_DISABLED" ||
            error.code === "AI_NOT_CONFIGURED" ||
            error.code === "AI_TIMEOUT"
          ? "SERVICE_UNAVAILABLE"
          : "AI_PROVIDER_ERROR";
    return new ServiceError(code, error.statusCode, error.message);
  }
  if (error instanceof PersistenceError) {
    const code: ApiErrorCode =
      error.code === "NOT_FOUND"
        ? "NOT_FOUND"
        : error.code === "PERSISTENCE_UNAVAILABLE"
          ? "SERVICE_UNAVAILABLE"
          : "VERSION_CONFLICT";
    return new ServiceError(code, error.statusCode, error.message);
  }
  return new ServiceError("INTERNAL_ERROR", 500, "An unexpected server error occurred.");
}

export interface SolverPort {
  solve(input: {
    workspace: Workspace;
    versionNumber: number;
    dataset: InputDataset | null;
    constraints: readonly ConstraintRule[];
    previousSchedule?: GeneratedSchedule | null;
    preserveLockedAssignments: boolean;
    maxIterations: number;
    timeoutMs: number;
    actorId: Uuid;
  }): Promise<GeneratedSchedule>;
}

export interface ValidatorPort {
  validate(input: {
    workspace: Workspace;
    versionNumber: number;
    dataset: InputDataset | null;
    constraints: readonly ConstraintRule[];
    schedule: GeneratedSchedule | null;
  }): Promise<ValidationReport>;
}

export interface AiInterpreterPort {
  readonly providerName: string;
  interpretInstruction(input: {
    workspaceId: Uuid;
    workflowKind: WorkflowKind;
    instruction: string;
  }): Promise<ConstraintRule[]>;
}

export interface ExtractedDocumentItem {
  recordType: string;
  pageNumber?: number;
  rawPayload: JsonObject;
  normalizedPayload: JsonObject;
  confidence: number;
  lowConfidenceFields?: readonly string[];
}

export interface DocumentExtractorPort {
  readonly providerName: string;
  extractDocument(input: {
    workspaceId: Uuid;
    workflowKind: WorkflowKind;
    fileName: string;
    mimeType: string;
    bytes: Uint8Array;
  }): Promise<{ records: readonly ExtractedDocumentItem[] }>;
}
