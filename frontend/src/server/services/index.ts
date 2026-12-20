/**
 * Server-side application service boundary (CP-07 / CP-31).
 * Orchestrates validated inputs, domain solver calls, and repository adapters.
 * Secrets stay server-side; route handlers stay thin and call these services.
 */

export const SERVER_SERVICES_LAYER = "server-services" as const;

export {
  getAiFeatureAvailability,
  isAiUnavailableError,
  type AiFeatureAvailability,
  type AiFeatureAvailabilitySummary,
} from "./ai-fallback.ts";
export { getDataHandlingDisclosure, type DataHandlingDisclosure } from "./privacy-disclosure.ts";
export {
  assertSafeCsvCell,
  assertSafeCsvText,
  assertSafeDocumentBinary,
  decodeStrictBase64,
  normalizeMimeType,
  sanitizeAndValidateFileName,
} from "./file-security.ts";
export {
  assertSafeAiStructuredOutput,
  detectPromptInjection,
  minimizeAndRedactForProvider,
  sanitizeFileNameForPrompt,
  wrapUntrustedDataForPrompt,
  type PromptInjectionCheckResult,
} from "./prompt-safety.ts";
export {
  DEFAULT_AI_TIMEOUT_MS,
  executeWithSafeRetry,
  isRetryableServiceError,
  runWithTimeout,
  type SafeRetryOptions,
} from "./runtime-guards.ts";

import {
  createAiProviderAdapter,
  getDefaultPersistenceAdapter,
  getSafeAiProviderStatus,
  type AiModelAdapter,
  type AiProviderStatus,
  type PersistenceAdapter,
} from "../adapters/index.ts";
import { getSafeEnvSummary, getServerEnv, type SafeEnvSummary } from "../env.ts";
import { createWorkspaceRepository, type WorkspaceRepository } from "../repositories/index.ts";
import { ExportService } from "./export.service.ts";
import { DocumentExtractionService } from "./extraction.service.ts";
import { GenerationService } from "./generation.service.ts";
import { ImportProvenanceService } from "./import-provenance.service.ts";
import { ImportService } from "./import.service.ts";
import { InterpretationService } from "./interpretation.service.ts";
import type {
  AiInterpreterPort,
  DocumentExtractorPort,
  SolverPort,
  ValidatorPort,
} from "./service.types.ts";
import { StructuredAiDocumentExtractor } from "./structured-extraction.ts";
import { StructuredAiRuleInterpreter } from "./structured-interpretation.ts";
import { ValidationService } from "./validation.service.ts";
import { WorkspaceService } from "./workspace.service.ts";

export {
  ServiceError,
  assertServerOnlyServiceContext,
  mapDomainErrorToServiceError,
  type AiInterpreterPort,
  type DocumentExtractorPort,
  type ExtractedDocumentItem,
  type ServiceContext,
  type SolverPort,
  type ValidatorPort,
} from "./service.types.ts";

export { WorkspaceService } from "./workspace.service.ts";
export {
  normalizeCsvRow,
  type CsvNormalizationError,
  type NormalizedCsvRowResult,
} from "./csv-normalization.ts";
export {
  ImportProvenanceService,
  type ApplyReviewedBatchResult,
  type ProvenanceSummaryCounts,
  type ReviewExtractionRecordResult,
  type WorkspaceProvenanceResult,
} from "./import-provenance.service.ts";
export {
  ImportService,
  type CsvImportPreviewResult,
  type ImportRowError,
  type RawCsvUploadInput,
} from "./import.service.ts";
export {
  EXTRACTION_PAYLOAD_SCHEMAS,
  StructuredAiDocumentExtractor,
  buildStructuredExtractionPrompt,
  parseAndValidateAiExtractionOutput,
} from "./structured-extraction.ts";
export {
  DocumentExtractionService,
  LOW_CONFIDENCE_THRESHOLD,
  type DocumentExtractionResult,
  type DocumentExtractionStatus,
  type DocumentExtractionUploadInput,
} from "./extraction.service.ts";
export {
  StructuredAiRuleInterpreter,
  detectRuleContradictions,
  type ContradictionCheckResult,
} from "./structured-interpretation.ts";
export {
  InterpretationService,
  type ConfirmConstraintResult,
  type InterpretConstraintResult,
  type RuleInterpretationStatus,
} from "./interpretation.service.ts";
export { ValidationService, type WorkspaceValidationResult } from "./validation.service.ts";
export {
  GenerationService,
  type GenerationProgressSummary,
  type WorkspaceGenerationResult,
} from "./generation.service.ts";
export { ExportService, type GeneratedExportArtifact } from "./export.service.ts";

export interface ServerServicesContainer {
  envSummary: SafeEnvSummary;
  aiStatus: AiProviderStatus;
  aiAdapter: AiModelAdapter;
  repository: WorkspaceRepository;
  workspaces: WorkspaceService;
  imports: ImportService;
  provenance: ImportProvenanceService;
  extractions: DocumentExtractionService;
  interpretation: InterpretationService;
  validation: ValidationService;
  generation: GenerationService;
  exports: ExportService;
}

export interface CreateServerServicesOptions {
  adapter?: PersistenceAdapter;
  solverPort?: SolverPort;
  validatorPort?: ValidatorPort;
  aiAdapter?: AiModelAdapter;
  aiInterpreter?: AiInterpreterPort;
  documentExtractor?: DocumentExtractorPort;
  aiTimeoutMs?: number;
}

export function createServerServices(
  options: CreateServerServicesOptions = {}
): ServerServicesContainer {
  const envSummary = getSafeEnvSummary(getServerEnv());
  const adapter = options.adapter ?? getDefaultPersistenceAdapter();
  const repository = createWorkspaceRepository(adapter);
  const aiAdapter = options.aiAdapter ?? createAiProviderAdapter();
  const aiStatus = getSafeAiProviderStatus(aiAdapter);
  const resolvedExtractor =
    options.documentExtractor ??
    (aiStatus.enabled ? new StructuredAiDocumentExtractor(aiAdapter) : undefined);
  const resolvedInterpreter =
    options.aiInterpreter ??
    (aiStatus.enabled ? new StructuredAiRuleInterpreter(aiAdapter) : undefined);

  return {
    envSummary,
    aiStatus,
    aiAdapter,
    repository,
    workspaces: new WorkspaceService(repository),
    imports: new ImportService(repository),
    provenance: new ImportProvenanceService(repository),
    extractions: new DocumentExtractionService(repository, resolvedExtractor, options.aiTimeoutMs),
    interpretation: new InterpretationService(repository, resolvedInterpreter, options.aiTimeoutMs),
    validation: new ValidationService(repository, options.validatorPort),
    generation: new GenerationService(repository, options.solverPort),
    exports: new ExportService(repository),
  };
}
