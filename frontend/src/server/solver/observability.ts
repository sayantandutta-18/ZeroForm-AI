/**
 * Structured observability, PII/secret redaction, generation metrics, and
 * safe audit event builders (CP-77).
 *
 * Pure module: never logs or exposes student names, emails, candidate numbers,
 * or server secrets. Reuses canonical `AuditEvent` and `JsonObject` contracts from `@/types`.
 */

import type {
  AuditAction,
  AuditEvent,
  GeneratedSchedule,
  IsoTimestamp,
  JsonObject,
  JsonValue,
  Uuid,
  ValidationReport,
  WorkflowKind,
} from "@/types";
import { deterministicUuid, stableStringify } from "./constraints.ts";

/* -------------------------------------------------------------------------- */
/* Constants & Redaction Rules                                                */
/* -------------------------------------------------------------------------- */

const SENSITIVE_FIELD_KEYS = new Set([
  "displayname",
  "studentnumber",
  "candidatenumber",
  "email",
  "phone",
  "address",
  "rawpayload",
  "password",
  "secret",
  "sessionsecret",
  "apikey",
  "gemini_api_key",
  "supabase_service_role_key",
  "database_url",
  "authorization",
  "cookie",
  "token",
]);

const REDACTED_MARKER = "[REDACTED]" as const;

export type LogLevel = "info" | "warn" | "error";

export interface StructuredLogEntry {
  readonly timestamp: IsoTimestamp;
  readonly level: LogLevel;
  readonly event: string;
  readonly requestId: string;
  readonly workspaceId?: Uuid;
  readonly workflowKind?: WorkflowKind;
  readonly durationMs?: number;
  readonly errorCode?: string;
  readonly metadata: JsonObject;
}

export interface GenerationTelemetry {
  readonly workflowKind: WorkflowKind;
  readonly status: GeneratedSchedule["status"];
  readonly solverVersion: string;
  readonly algorithm: string;
  readonly durationMs: number;
  readonly iterations: number;
  readonly timedOut: boolean;
  readonly hardConstraintsPassed: boolean;
  readonly softScore: number;
  readonly assignmentCount: number;
}

export interface ValidationTelemetry {
  readonly validatorVersion: string;
  readonly isValid: boolean;
  readonly hardViolationCount: number;
  readonly softWarningCount: number;
  readonly findingCount: number;
}

/* -------------------------------------------------------------------------- */
/* Redaction Helpers                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Redacts bearer tokens, API keys, and connection strings from error/log strings.
 */
export function redactSensitiveText(input: string): string {
  return input
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, `Bearer ${REDACTED_MARKER}`)
    .replace(/AIza[0-9A-Za-z\-_]{10,}/g, REDACTED_MARKER)
    .replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, `postgres://${REDACTED_MARKER}`)
    .replace(/(api[_-]?key|secret|token|password)\s*[:=]\s*[^\s,;]+/gi, `$1=${REDACTED_MARKER}`);
}

/**
 * Recursively redacts sensitive student, candidate, and credential fields from JSON values.
 */
export function redactSensitiveValue(value: unknown, depth = 0): JsonValue {
  if (depth > 8) {
    return REDACTED_MARKER;
  }
  if (value === null || typeof value === "boolean" || typeof value === "number") {
    return value;
  }
  if (typeof value === "string") {
    return redactSensitiveText(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const sanitized: Record<string, JsonValue> = {};
    for (const key of Object.keys(record).sort()) {
      const normalizedKey = key.trim().toLowerCase();
      if (SENSITIVE_FIELD_KEYS.has(normalizedKey)) {
        sanitized[key] = REDACTED_MARKER;
      } else {
        const val = record[key];
        if (val !== undefined) {
          sanitized[key] = redactSensitiveValue(val, depth + 1);
        }
      }
    }
    return sanitized;
  }
  return String(value);
}

export function redactMetadata(metadata: Readonly<Record<string, unknown>>): JsonObject {
  const result = redactSensitiveValue(metadata);
  if (result !== null && typeof result === "object" && !Array.isArray(result)) {
    return result as JsonObject;
  }
  return {};
}

/* -------------------------------------------------------------------------- */
/* Structured Logging & Safe Error Tracking                                   */
/* -------------------------------------------------------------------------- */

export interface CreateStructuredLogInput {
  readonly timestamp: IsoTimestamp;
  readonly level: LogLevel;
  readonly event: string;
  readonly requestId: string;
  readonly workspaceId?: Uuid;
  readonly workflowKind?: WorkflowKind;
  readonly durationMs?: number;
  readonly errorCode?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export function createStructuredLogEntry(input: CreateStructuredLogInput): StructuredLogEntry {
  return {
    timestamp: input.timestamp,
    level: input.level,
    event: input.event.trim(),
    requestId: input.requestId.trim(),
    ...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
    ...(input.workflowKind ? { workflowKind: input.workflowKind } : {}),
    ...(input.durationMs !== undefined ? { durationMs: Math.max(0, input.durationMs) } : {}),
    ...(input.errorCode ? { errorCode: input.errorCode } : {}),
    metadata: redactMetadata(input.metadata ?? {}),
  };
}

export function createSafeErrorLog(params: {
  readonly timestamp: IsoTimestamp;
  readonly requestId: string;
  readonly event: string;
  readonly error: unknown;
  readonly errorCode?: string;
  readonly workspaceId?: Uuid;
  readonly workflowKind?: WorkflowKind;
  readonly durationMs?: number;
}): StructuredLogEntry {
  const errorName = params.error instanceof Error ? params.error.name : "UnknownError";
  const rawMessage = params.error instanceof Error ? params.error.message : String(params.error);

  return createStructuredLogEntry({
    timestamp: params.timestamp,
    level: "error",
    event: params.event,
    requestId: params.requestId,
    workspaceId: params.workspaceId,
    workflowKind: params.workflowKind,
    durationMs: params.durationMs,
    errorCode: params.errorCode ?? errorName,
    metadata: {
      errorName,
      safeMessage: redactSensitiveText(rawMessage).slice(0, 300),
    },
  });
}

/* -------------------------------------------------------------------------- */
/* Solver Telemetry & Audit Event Builders                                    */
/* -------------------------------------------------------------------------- */

export function buildGenerationTelemetry(
  schedule: GeneratedSchedule,
  measuredDurationMs?: number
): GenerationTelemetry {
  return {
    workflowKind: schedule.workflowKind,
    status: schedule.status,
    solverVersion: schedule.metadata.solverVersion,
    algorithm: schedule.metadata.algorithm,
    durationMs: measuredDurationMs ?? schedule.metadata.durationMs,
    iterations: schedule.metadata.iterations,
    timedOut: schedule.metadata.timedOut,
    hardConstraintsPassed: schedule.hardConstraintsPassed,
    softScore: schedule.softScore,
    assignmentCount: schedule.assignments.length,
  };
}

export function buildValidationTelemetry(report: ValidationReport): ValidationTelemetry {
  return {
    validatorVersion: report.validatorVersion,
    isValid: report.isValid,
    hardViolationCount: report.hardViolationCount,
    softWarningCount: report.softWarningCount,
    findingCount: report.findings.length,
  };
}

export interface CreateSafeAuditEventInput {
  readonly institutionId: Uuid;
  readonly workspaceId: Uuid | null;
  readonly actorId: Uuid;
  readonly action: AuditAction;
  readonly resourceType: string;
  readonly resourceId: Uuid;
  readonly requestId: string;
  readonly createdAt: IsoTimestamp;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

/**
 * Produces a schema-valid `AuditEvent` with all sensitive fields redacted.
 */
export function createSafeAuditEvent(input: CreateSafeAuditEventInput): AuditEvent {
  const safeMeta = redactMetadata(input.metadata ?? {});
  const idKey = stableStringify({
    institutionId: input.institutionId,
    workspaceId: input.workspaceId,
    actorId: input.actorId,
    action: input.action,
    resourceId: input.resourceId,
    requestId: input.requestId,
    createdAt: input.createdAt,
  });

  return {
    id: deterministicUuid("zeroform-audit", idKey),
    institutionId: input.institutionId,
    workspaceId: input.workspaceId,
    actorId: input.actorId,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    metadata: safeMeta,
    requestId: input.requestId,
    createdAt: input.createdAt,
  };
}
