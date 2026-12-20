/**
 * Core Zod primitives, limits, enumerations, API envelopes, and structured validation helpers (CP-23).
 */

import { z } from "zod";
import {
  DOMAIN_CONTRACT_VERSION,
  PLAN_LIFECYCLE_STATES,
  WORKFLOW_KINDS,
  type ApiErrorDetail,
  type JsonValue,
} from "../types/index.ts";

export const SCHEMA_LIMITS = {
  titleMin: 1,
  titleMax: 160,
  descriptionMax: 2000,
  codeMin: 1,
  codeMax: 32,
  nameMin: 1,
  nameMax: 120,
  emailMax: 254,
  instructionMax: 2000,
  reasonMax: 500,
  maxCourses: 500,
  maxRooms: 200,
  maxTimeSlots: 200,
  maxStudents: 2000,
  maxCandidates: 5000,
  maxFaculty: 500,
  maxRequirements: 1000,
  maxSeatsPerRoom: 1000,
  maxRoomRows: 100,
  maxRoomColumns: 100,
  maxRoomCapacity: 10000,
  maxConstraints: 200,
  maxFindings: 2000,
  maxCsvBytes: 2 * 1024 * 1024,
  maxDocumentBytes: 10 * 1024 * 1024,
  maxImportRows: 5000,
} as const;

export const uuidSchema = z.string().uuid();
export const isoTimestampSchema = z.string().datetime({ offset: true });
export const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD date");
export const time24hSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Expected HH:MM 24-hour time");

export function boundedString(min: number, max: number): z.ZodString {
  return z.string().trim().min(min).max(max);
}

export function timeMinutes(hhmm: string): number {
  const [hoursStr, minutesStr] = hhmm.split(":");
  return Number(hoursStr) * 60 + Number(minutesStr);
}

export const jsonPrimitiveSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);

export const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([jsonPrimitiveSchema, z.array(jsonValueSchema), z.record(z.string(), jsonValueSchema)])
);

export const jsonObjectSchema = z.record(z.string(), jsonValueSchema);

export const workflowKindSchema = z.enum(WORKFLOW_KINDS);
export const planLifecycleStateSchema = z.enum(PLAN_LIFECYCLE_STATES);
export const accountStatusSchema = z.enum(["active", "invited", "suspended"]);
export const membershipRoleSchema = z.enum([
  "owner",
  "admin",
  "scheduler",
  "reviewer",
  "viewer",
  "auditor",
  "demo_user",
]);

export const apiErrorCodeSchema = z.enum([
  "BAD_REQUEST",
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "VERSION_CONFLICT",
  "FILE_TOO_LARGE",
  "UNSUPPORTED_MEDIA_TYPE",
  "VALIDATION_FAILED",
  "CONSTRAINT_VIOLATION",
  "RATE_LIMITED",
  "AI_PROVIDER_ERROR",
  "SERVICE_UNAVAILABLE",
  "INTERNAL_ERROR",
]);

export const institutionSchema = z.strictObject({
  id: uuidSchema,
  name: boundedString(1, SCHEMA_LIMITS.nameMax),
  slug: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9-]+$/),
  timezone: boundedString(1, 64),
  isDemo: z.boolean(),
  createdAt: isoTimestampSchema,
});

export const userSchema = z.strictObject({
  id: uuidSchema,
  email: z.string().trim().email().max(SCHEMA_LIMITS.emailMax),
  displayName: boundedString(1, SCHEMA_LIMITS.nameMax),
  status: accountStatusSchema,
  createdAt: isoTimestampSchema,
});

export const membershipSchema = z.strictObject({
  id: uuidSchema,
  institutionId: uuidSchema,
  userId: uuidSchema,
  role: membershipRoleSchema,
  status: accountStatusSchema,
  createdAt: isoTimestampSchema,
});

export const apiErrorDetailSchema = z.strictObject({
  field: z.string().min(1).max(200).optional(),
  ruleCode: z.string().min(1).max(64).optional(),
  reason: boundedString(1, 500),
});

export const apiResponseMetaSchema = z.strictObject({
  requestId: boundedString(1, 128),
  contractVersion: z.literal(DOMAIN_CONTRACT_VERSION).optional(),
});

export function createApiSuccessSchema<TSchema extends z.ZodTypeAny>(dataSchema: TSchema) {
  return z.strictObject({
    data: dataSchema,
    meta: apiResponseMetaSchema,
  });
}

export const apiErrorResponseSchema = z.strictObject({
  error: z.strictObject({
    code: apiErrorCodeSchema,
    message: boundedString(1, 500),
    details: z.array(apiErrorDetailSchema).max(100).optional(),
    requestId: boundedString(1, 128),
  }),
});

export function formatZodIssues(error: z.ZodError): ApiErrorDetail[] {
  return error.issues.slice(0, 50).map((issue) => ({
    field: issue.path.length > 0 ? issue.path.join(".") : undefined,
    reason: issue.message,
  }));
}

export type ValidationResult<TData> =
  | { ok: true; data: TData }
  | {
      ok: false;
      code: "VALIDATION_FAILED";
      message: string;
      details: ApiErrorDetail[];
    };

export function validateWithSchema<TData>(
  schema: z.ZodType<TData>,
  input: unknown
): ValidationResult<TData> {
  const parsed = schema.safeParse(input);
  if (parsed.success) {
    return { ok: true, data: parsed.data };
  }
  return {
    ok: false,
    code: "VALIDATION_FAILED",
    message: "One or more fields are invalid.",
    details: formatZodIssues(parsed.error),
  };
}
