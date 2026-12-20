import assert from "node:assert/strict";
import test from "node:test";
import { auditEventSchema } from "../src/schemas/index.ts";
import {
  buildGenerationTelemetry,
  buildValidationTelemetry,
  createSafeAuditEvent,
  createSafeErrorLog,
  createSampleCbcsInput,
  createStructuredLogEntry,
  redactMetadata,
  redactSensitiveText,
  solveWorkflow,
} from "../src/server/solver/index.ts";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const INSTITUTION_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "44444444-4444-4444-8444-444444444444";
const FIXED_TIMESTAMP = "2026-12-20T10:30:00.000Z";

test("CP-77 redacts student PII, bearer tokens, and secrets from logs and metadata", () => {
  const raw =
    "Failed for Bearer sk-secret-token-12345 at postgres://user:pass@db.internal:5432/app apiKey=AIzaSyTestKey1234567890";
  const redacted = redactSensitiveText(raw);

  assert.equal(redacted.includes("sk-secret-token"), false);
  assert.equal(redacted.includes("pass@db.internal"), false);
  assert.equal(redacted.includes("AIzaSyTestKey"), false);
  assert.equal(redacted.includes("[REDACTED]"), true);

  const meta = redactMetadata({
    workspaceId: WORKSPACE_ID,
    displayName: "Aarav Sen",
    studentNumber: "ST-101",
    candidateNumber: "EX-001",
    email: "aarav@example.edu",
    nested: {
      sessionSecret: "super-secret-value",
      count: 42,
    },
  });

  assert.equal(meta.displayName, "[REDACTED]");
  assert.equal(meta.studentNumber, "[REDACTED]");
  assert.equal(meta.candidateNumber, "[REDACTED]");
  assert.equal(meta.email, "[REDACTED]");
  assert.deepEqual(meta.nested, {
    count: 42,
    sessionSecret: "[REDACTED]",
  });
});

test("CP-77 creates structured logs, safe error logs, and schema-valid audit events", () => {
  const solved = solveWorkflow({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    workflowKind: "course-planner",
    input: createSampleCbcsInput(),
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });

  const genTelemetry = buildGenerationTelemetry(solved.schedule, 12.5);
  assert.equal(genTelemetry.workflowKind, "course-planner");
  assert.equal(genTelemetry.durationMs, 12.5);
  assert.equal(genTelemetry.assignmentCount, 5);

  assert.ok(solved.validation);
  const valTelemetry = buildValidationTelemetry(solved.validation.report);
  assert.equal(valTelemetry.isValid, true);
  assert.equal(valTelemetry.hardViolationCount, 0);

  const logEntry = createStructuredLogEntry({
    timestamp: FIXED_TIMESTAMP,
    level: "info",
    event: "schedule.generated",
    requestId: "req-123",
    workspaceId: WORKSPACE_ID,
    workflowKind: "course-planner",
    durationMs: 12.5,
    metadata: { ...genTelemetry },
  });
  assert.equal(logEntry.requestId, "req-123");
  assert.equal(logEntry.durationMs, 12.5);

  const errLog = createSafeErrorLog({
    timestamp: FIXED_TIMESTAMP,
    requestId: "req-124",
    event: "solver.failed",
    error: new Error("Upstream error with Bearer abcdef12345"),
    errorCode: "INTERNAL_ERROR",
    workspaceId: WORKSPACE_ID,
  });
  assert.equal(errLog.level, "error");
  assert.equal(String(errLog.metadata.safeMessage).includes("abcdef12345"), false);

  const audit = createSafeAuditEvent({
    institutionId: INSTITUTION_ID,
    workspaceId: WORKSPACE_ID,
    actorId: USER_ID,
    action: "schedule.generated",
    resourceType: "schedule",
    resourceId: solved.schedule.id,
    requestId: "req-123",
    createdAt: FIXED_TIMESTAMP,
    metadata: {
      algorithm: solved.schedule.metadata.algorithm,
      displayName: "ShouldBeRedacted",
    },
  });

  assert.equal(audit.metadata.displayName, "[REDACTED]");
  assert.equal(auditEventSchema.safeParse(audit).success, true);
});
