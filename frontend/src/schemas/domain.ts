/**
 * Runtime Zod schemas for workspace envelopes, imports, constraints, generation,
 * validation reports, approvals, exports, and API request DTOs (CP-23).
 */

import { z } from "zod";
import {
  SCHEMA_LIMITS,
  boundedString,
  isoTimestampSchema,
  jsonObjectSchema,
  planLifecycleStateSchema,
  uuidSchema,
  workflowKindSchema,
} from "./common.ts";
import { workflowInputPayloadSchema, workflowOutputPayloadSchema } from "./workflows.ts";

/* -------------------------------------------------------------------------- */
/* Imports, Provenance & Datasets                                             */
/* -------------------------------------------------------------------------- */

export const importSourceKindSchema = z.enum(["csv", "manual", "seed", "pdf", "image"]);
export const importBatchStatusSchema = z.enum([
  "pending",
  "processing",
  "needs_review",
  "confirmed",
  "failed",
]);
export const extractionReviewStatusSchema = z.enum([
  "pending",
  "confirmed",
  "corrected",
  "rejected",
]);

export const sourceReferenceSchema = z.strictObject({
  fileName: boundedString(1, 255),
  rowNumber: z.number().int().min(1).max(SCHEMA_LIMITS.maxImportRows).optional(),
  pageNumber: z.number().int().min(1).max(500).optional(),
  columnName: boundedString(1, 120).optional(),
});

export const normalizationWarningSchema = z.strictObject({
  code: boundedString(1, 64),
  field: boundedString(1, 120),
  rawValue: z.string().max(1000),
  normalizedValue: z.string().max(1000),
  message: boundedString(1, 500),
  sourceRef: sourceReferenceSchema.optional(),
});

export const importBatchSchema = z.strictObject({
  id: uuidSchema,
  workspaceId: uuidSchema,
  sourceKind: importSourceKindSchema,
  fileName: boundedString(1, 255),
  mimeType: boundedString(1, 128),
  byteSize: z.number().int().min(0).max(SCHEMA_LIMITS.maxDocumentBytes),
  checksumSha256: z.string().regex(/^[a-f0-9]{64}$/i, "Expected SHA-256 hex digest"),
  status: importBatchStatusSchema,
  rowCount: z.number().int().min(0).max(SCHEMA_LIMITS.maxImportRows),
  errorCount: z.number().int().min(0).max(SCHEMA_LIMITS.maxImportRows),
  createdBy: uuidSchema,
  createdAt: isoTimestampSchema,
});

export const extractionRecordSchema = z.strictObject({
  id: uuidSchema,
  importBatchId: uuidSchema,
  workspaceId: uuidSchema,
  recordType: boundedString(1, 64),
  sourceRef: sourceReferenceSchema,
  rawPayload: jsonObjectSchema,
  normalizedPayload: jsonObjectSchema,
  confidence: z.number().min(0).max(1),
  reviewStatus: extractionReviewStatusSchema,
  correctedBy: uuidSchema.nullable(),
  correctedAt: isoTimestampSchema.nullable(),
});

export const inputDatasetSchema = z.strictObject({
  id: uuidSchema,
  workspaceId: uuidSchema,
  versionNumber: z.number().int().min(1),
  workflowKind: workflowKindSchema,
  payload: workflowInputPayloadSchema,
  sourceBatchIds: z.array(uuidSchema).max(200),
  normalizationWarnings: z.array(normalizationWarningSchema).max(2000),
  updatedAt: isoTimestampSchema,
});

/* -------------------------------------------------------------------------- */
/* Constraints & AI Rule Interpretation                                       */
/* -------------------------------------------------------------------------- */

export const constraintSeveritySchema = z.enum(["hard", "soft"]);
export const constraintSourceTypeSchema = z.enum(["manual", "ai_interpreted", "template"]);
export const constraintConfirmationStatusSchema = z.enum([
  "pending_confirmation",
  "confirmed",
  "rejected",
]);

export const constraintRuleSchema = z.strictObject({
  id: uuidSchema,
  workspaceId: uuidSchema,
  workflowKind: workflowKindSchema,
  code: boundedString(1, 64),
  category: boundedString(1, 64),
  label: boundedString(1, SCHEMA_LIMITS.titleMax),
  severity: constraintSeveritySchema,
  weight: z.number().min(0).max(1000).optional(),
  parameters: jsonObjectSchema,
  sourceType: constraintSourceTypeSchema,
  sourceText: boundedString(1, SCHEMA_LIMITS.instructionMax).optional(),
  confidence: z.number().min(0).max(1).optional(),
  confirmationStatus: constraintConfirmationStatusSchema,
  confirmedBy: uuidSchema.nullable(),
  confirmedAt: isoTimestampSchema.nullable(),
  isEnabled: z.boolean(),
});

/* -------------------------------------------------------------------------- */
/* Assignments, Generation, Validation & Approvals                            */
/* -------------------------------------------------------------------------- */

export const solverRunStatusSchema = z.enum(["completed", "infeasible", "timed_out", "failed"]);

export const assignmentPositionSchema = z.strictObject({
  x: z.number().finite().optional(),
  y: z.number().finite().optional(),
  row: z.number().int().min(1).max(SCHEMA_LIMITS.maxRoomRows).optional(),
  column: z.number().int().min(1).max(SCHEMA_LIMITS.maxRoomColumns).optional(),
  orderIndex: z.number().int().min(0).max(100000).optional(),
});

export const allocationAssignmentSchema = z.strictObject({
  id: uuidSchema,
  workspaceId: uuidSchema,
  versionNumber: z.number().int().min(1),
  entityType: z.enum(["course", "student", "candidate", "teaching_requirement"]),
  entityId: uuidSchema,
  resourceId: uuidSchema,
  slotId: uuidSchema.nullable(),
  position: assignmentPositionSchema.optional(),
  isLocked: z.boolean(),
  metadata: jsonObjectSchema.optional(),
});

export const generationMetadataSchema = z.strictObject({
  solverVersion: boundedString(1, 32),
  algorithm: boundedString(1, 64),
  seed: z.number().int().min(0).optional(),
  durationMs: z.number().min(0).max(300000),
  iterations: z.number().int().min(0).max(10000000),
  timedOut: z.boolean(),
  constraintSetHash: boundedString(1, 128),
  aiAssisted: z.boolean(),
  generatedBy: uuidSchema,
  generatedAt: isoTimestampSchema,
});

export const generatedScheduleSchema = z.strictObject({
  id: uuidSchema,
  workspaceId: uuidSchema,
  versionNumber: z.number().int().min(1),
  workflowKind: workflowKindSchema,
  status: solverRunStatusSchema,
  output: workflowOutputPayloadSchema,
  assignments: z.array(allocationAssignmentSchema).max(SCHEMA_LIMITS.maxCandidates),
  hardConstraintsPassed: z.boolean(),
  softScore: z.number().min(0).max(10000),
  explanations: z.array(boundedString(1, 500)).max(200),
  metadata: generationMetadataSchema,
});

export const validationSeveritySchema = z.enum(["error", "warning", "info"]);

export const validationFindingSchema = z.strictObject({
  id: uuidSchema,
  ruleCode: boundedString(1, 64),
  severity: validationSeveritySchema,
  entityRefs: z.array(uuidSchema).max(100),
  message: boundedString(1, 500),
  explanation: boundedString(1, 1000),
  suggestedAction: boundedString(1, 500).optional(),
});

export const validationReportSchema = z.strictObject({
  id: uuidSchema,
  workspaceId: uuidSchema,
  versionNumber: z.number().int().min(1),
  validatorVersion: boundedString(1, 32),
  isValid: z.boolean(),
  hardViolationCount: z.number().int().min(0),
  softWarningCount: z.number().int().min(0),
  findings: z.array(validationFindingSchema).max(SCHEMA_LIMITS.maxFindings),
  validatedAt: isoTimestampSchema,
});

export const approvalDecisionSchema = z.enum(["approved", "rejected"]);

export const approvalRecordSchema = z.strictObject({
  id: uuidSchema,
  workspaceId: uuidSchema,
  versionNumber: z.number().int().min(1),
  decision: approvalDecisionSchema,
  reason: boundedString(1, SCHEMA_LIMITS.reasonMax),
  decidedBy: uuidSchema,
  decidedAt: isoTimestampSchema,
});

export const auditActionSchema = z.enum([
  "workspace.created",
  "workspace.updated",
  "workspace.archived",
  "workspace.deleted",
  "import.uploaded",
  "import.corrected",
  "constraint.interpreted",
  "constraint.confirmed",
  "schedule.generated",
  "schedule.moved",
  "schedule.validated",
  "schedule.approved",
  "schedule.published",
  "export.generated",
]);

export const auditEventSchema = z.strictObject({
  id: uuidSchema,
  institutionId: uuidSchema,
  workspaceId: uuidSchema.nullable(),
  actorId: uuidSchema,
  action: auditActionSchema,
  resourceType: boundedString(1, 64),
  resourceId: uuidSchema,
  metadata: jsonObjectSchema,
  requestId: boundedString(1, 128),
  createdAt: isoTimestampSchema,
});

/* -------------------------------------------------------------------------- */
/* Workspace & Version Entities                                               */
/* -------------------------------------------------------------------------- */

export const workspaceSchema = z.strictObject({
  id: uuidSchema,
  institutionId: uuidSchema,
  ownerUserId: uuidSchema,
  workflowKind: workflowKindSchema,
  title: boundedString(SCHEMA_LIMITS.titleMin, SCHEMA_LIMITS.titleMax),
  description: boundedString(1, SCHEMA_LIMITS.descriptionMax).optional(),
  status: planLifecycleStateSchema,
  currentVersion: z.number().int().min(1),
  publishedVersion: z.number().int().min(1).nullable(),
  isDemo: z.boolean(),
  createdAt: isoTimestampSchema,
  updatedAt: isoTimestampSchema,
  archivedAt: isoTimestampSchema.nullable(),
});

export const workspaceSummarySchema = z.strictObject({
  id: uuidSchema,
  workflowKind: workflowKindSchema,
  title: boundedString(SCHEMA_LIMITS.titleMin, SCHEMA_LIMITS.titleMax),
  status: planLifecycleStateSchema,
  currentVersion: z.number().int().min(1),
  publishedVersion: z.number().int().min(1).nullable(),
  isDemo: z.boolean(),
  updatedAt: isoTimestampSchema,
});

export const workspaceVersionSchema = z.strictObject({
  id: uuidSchema,
  workspaceId: uuidSchema,
  versionNumber: z.number().int().min(1),
  lifecycleState: planLifecycleStateSchema,
  inputDataset: inputDatasetSchema.nullable(),
  constraints: z.array(constraintRuleSchema).max(SCHEMA_LIMITS.maxConstraints),
  schedule: generatedScheduleSchema.nullable(),
  validationReport: validationReportSchema.nullable(),
  changeSummary: boundedString(1, 500),
  createdBy: uuidSchema,
  createdAt: isoTimestampSchema,
});

/* -------------------------------------------------------------------------- */
/* API Input DTO Schemas                                                      */
/* -------------------------------------------------------------------------- */

export const workspaceIdParamSchema = z.strictObject({
  workspaceId: uuidSchema,
});

export const listWorkspacesQuerySchema = z.strictObject({
  workflowKind: workflowKindSchema.optional(),
  status: planLifecycleStateSchema.optional(),
  includeArchived: z.enum(["true", "false"]).optional(),
});

export const createWorkspaceRequestSchema = z.strictObject({
  workflowKind: workflowKindSchema,
  title: boundedString(SCHEMA_LIMITS.titleMin, SCHEMA_LIMITS.titleMax),
  description: boundedString(1, SCHEMA_LIMITS.descriptionMax).optional(),
  loadDemoSeed: z.boolean().optional(),
});

export const updateWorkspaceRequestSchema = z
  .strictObject({
    expectedVersion: z.number().int().min(1),
    title: boundedString(SCHEMA_LIMITS.titleMin, SCHEMA_LIMITS.titleMax).optional(),
    description: boundedString(1, SCHEMA_LIMITS.descriptionMax).optional(),
    inputPayload: workflowInputPayloadSchema.optional(),
    constraints: z.array(constraintRuleSchema).max(SCHEMA_LIMITS.maxConstraints).optional(),
    changeSummary: boundedString(1, 500).optional(),
  })
  .refine(
    (dto) =>
      dto.title !== undefined ||
      dto.description !== undefined ||
      dto.inputPayload !== undefined ||
      dto.constraints !== undefined,
    {
      message: "At least one mutable field must be provided",
    }
  );

export const csvImportRequestSchema = z.strictObject({
  expectedVersion: z.number().int().min(1),
  fileName: boundedString(1, 255),
  mimeType: z.enum(["text/csv", "application/csv", "text/plain"]),
  content: z
    .string()
    .min(1, "CSV content cannot be empty")
    .max(SCHEMA_LIMITS.maxCsvBytes, "CSV content exceeds size limit"),
});

export const correctExtractionRecordRequestSchema = z.strictObject({
  expectedVersion: z.number().int().min(1),
  reviewStatus: z.enum(["confirmed", "corrected", "rejected"]),
  normalizedPayload: jsonObjectSchema.optional(),
});

export const interpretConstraintRequestSchema = z.strictObject({
  expectedVersion: z.number().int().min(1),
  instruction: boundedString(3, SCHEMA_LIMITS.instructionMax),
  inputMode: z.enum(["text", "voice"]).optional(),
  transcriptConfidence: z.number().min(0).max(1).optional(),
});

export const confirmConstraintRequestSchema = z.strictObject({
  expectedVersion: z.number().int().min(1),
  constraintId: uuidSchema,
  confirmationStatus: z.enum(["confirmed", "rejected"]),
  isEnabled: z.boolean().optional(),
});

export const validateWorkspaceRequestSchema = z.strictObject({
  expectedVersion: z.number().int().min(1),
});

export const generateScheduleRequestSchema = z.strictObject({
  expectedVersion: z.number().int().min(1),
  preserveLockedAssignments: z.boolean().default(true),
  maxIterations: z.number().int().min(1).max(100000).default(10000),
  timeoutMs: z.number().int().min(50).max(30000).default(5000),
});

export const moveAssignmentRequestSchema = z.strictObject({
  expectedVersion: z.number().int().min(1),
  assignmentId: uuidSchema,
  destination: z.strictObject({
    resourceId: uuidSchema,
    slotId: uuidSchema.nullable(),
    position: assignmentPositionSchema.optional(),
  }),
  lockAfterMove: z.boolean().default(true),
});

export const approveWorkspaceRequestSchema = z.strictObject({
  expectedVersion: z.number().int().min(1),
  decision: approvalDecisionSchema,
  reason: boundedString(1, SCHEMA_LIMITS.reasonMax),
});

export const exportFormatSchema = z.enum(["csv", "ics", "print"]);

export const createExportRequestSchema = z.strictObject({
  expectedVersion: z.number().int().min(1),
  format: exportFormatSchema,
});

export const autosaveStatusSchema = z.enum([
  "idle",
  "dirty",
  "saving",
  "saved",
  "conflict",
  "error",
]);

export const saveReasonSchema = z.enum([
  "autosave",
  "manual_save",
  "pre_generation",
  "major_edit",
  "restore",
]);

export const autosaveWorkspaceRequestSchema = z
  .strictObject({
    expectedVersion: z.number().int().min(1),
    reason: saveReasonSchema.default("autosave"),
    title: boundedString(SCHEMA_LIMITS.titleMin, SCHEMA_LIMITS.titleMax).optional(),
    description: boundedString(1, SCHEMA_LIMITS.descriptionMax).optional(),
    inputPayload: workflowInputPayloadSchema.optional(),
    constraints: z.array(constraintRuleSchema).max(SCHEMA_LIMITS.maxConstraints).optional(),
    changeSummary: boundedString(1, 500).optional(),
  })
  .refine(
    (dto) =>
      dto.title !== undefined ||
      dto.description !== undefined ||
      dto.inputPayload !== undefined ||
      dto.constraints !== undefined,
    {
      message: "Autosave requires at least one modified workspace field",
    }
  );

export const restoreWorkspaceVersionRequestSchema = z.strictObject({
  expectedVersion: z.number().int().min(1),
  targetVersionNumber: z.number().int().min(1),
  reason: boundedString(1, SCHEMA_LIMITS.reasonMax).optional(),
});
