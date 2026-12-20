import assert from "node:assert/strict";
import test from "node:test";
import { validationReportSchema } from "../src/schemas/index.ts";
import {
  buildValidationReport,
  createDeterministicValidatorPort,
  createFinding,
  createSampleCbcsInput,
  createSampleExamSeatingInput,
  createSampleStudentArrangementInput,
  createSampleTeacherScheduleInput,
  formatUnifiedValidationReport,
  solveWorkflow,
  validateWorkflowSchedule,
} from "../src/server/solver/index.ts";
import type { Workspace } from "../src/types/index.ts";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const INSTITUTION_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "44444444-4444-4444-8444-444444444444";
const FIXED_TIMESTAMP = "2026-12-20T09:30:00.000Z";

test("CP-63 validateWorkflowSchedule and formatUnifiedValidationReport work identically across all 4 workflows", () => {
  const cases = [
    { kind: "course-planner" as const, input: createSampleCbcsInput() },
    { kind: "exam-seating" as const, input: createSampleExamSeatingInput() },
    { kind: "student-arrangement" as const, input: createSampleStudentArrangementInput() },
    { kind: "teacher-schedule" as const, input: createSampleTeacherScheduleInput() },
  ];

  for (const item of cases) {
    const solved = solveWorkflow({
      workspaceId: WORKSPACE_ID,
      versionNumber: 1,
      workflowKind: item.kind,
      input: item.input,
      generatedBy: USER_ID,
      generatedAt: FIXED_TIMESTAMP,
    });

    const { report } = validateWorkflowSchedule({
      workspaceId: WORKSPACE_ID,
      versionNumber: 1,
      workflowKind: item.kind,
      input: item.input,
      output: solved.schedule.output,
      validatedAt: FIXED_TIMESTAMP,
    });

    assert.equal(validationReportSchema.safeParse(report).success, true);
    const view = formatUnifiedValidationReport(item.kind, report);
    assert.equal(view.workflowKind, item.kind);
    assert.equal(view.isValid, true);
    assert.equal(view.publishEligible, true);
    assert.equal(view.counts.error, 0);
  }
});

test("CP-63 formats all severity types (error, warning, info) with remediations and metadata", () => {
  const err = createFinding({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    ruleCode: "EXAM_SEAT_BLOCKED",
    severity: "error",
    entityRefs: [WORKSPACE_ID],
    message: "Blocked seat assigned.",
    explanation: "Seat R2C3 is blocked.",
    suggestedAction: "Move candidate to an unblocked seat.",
  });
  const warn = createFinding({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    ruleCode: "CBCS_BALANCED_DAY_SPREAD",
    severity: "warning",
    entityRefs: [WORKSPACE_ID],
    message: "Day spread uneven.",
    explanation: "Monday has 4 courses.",
  });
  const info = createFinding({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    ruleCode: "SYS_SCHEDULE_NOT_GENERATED",
    severity: "info",
    entityRefs: [WORKSPACE_ID],
    message: "Draft not yet generated.",
    explanation: "Run generation to populate assignments.",
    suggestedAction: "Click Generate Schedule.",
  });

  const report = buildValidationReport({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    findings: [info, warn, err],
    validatedAt: FIXED_TIMESTAMP,
  });

  const view = formatUnifiedValidationReport("exam-seating", report);
  assert.equal(view.isValid, false);
  assert.equal(view.publishEligible, false);
  assert.deepEqual(view.counts, { error: 1, warning: 1, info: 1, total: 3 });
  assert.equal(view.items[0]?.severity, "error");
  assert.equal(view.items[1]?.severity, "warning");
  assert.equal(view.items[2]?.severity, "info");
  assert.equal(view.bySeverity.error[0]?.category, "capacity");
  assert.equal(view.bySeverity.warning[0]?.priority, "MEDIUM");
  assert.ok(view.bySeverity.warning[0]?.suggestedAction.length);
});

test("CP-63 handles missing dataset/output and conforms to Laptop 2 ValidatorPort contract", async () => {
  const missingDataset = validateWorkflowSchedule({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    workflowKind: "course-planner",
    input: null,
    output: null,
    validatedAt: FIXED_TIMESTAMP,
  });
  assert.equal(missingDataset.report.isValid, false);
  assert.equal(missingDataset.report.hardViolationCount, 1);

  const noOutput = validateWorkflowSchedule({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    workflowKind: "course-planner",
    input: createSampleCbcsInput(),
    output: null,
    validatedAt: FIXED_TIMESTAMP,
  });
  const view = formatUnifiedValidationReport("course-planner", noOutput.report);
  assert.equal(view.counts.info >= 1, true);
  assert.equal(view.counts.error >= 1, true);

  const port = createDeterministicValidatorPort();
  const workspace: Workspace = {
    id: WORKSPACE_ID,
    institutionId: INSTITUTION_ID,
    ownerUserId: USER_ID,
    workflowKind: "teacher-schedule",
    title: "Teacher Schedule",
    status: "GENERATED",
    currentVersion: 1,
    publishedVersion: null,
    isDemo: true,
    createdAt: FIXED_TIMESTAMP,
    updatedAt: FIXED_TIMESTAMP,
    archivedAt: null,
  };
  const teacherInput = createSampleTeacherScheduleInput();
  const solved = solveWorkflow({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    workflowKind: "teacher-schedule",
    input: teacherInput,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });

  const report = await port.validate({
    workspace,
    versionNumber: 1,
    dataset: {
      id: "55555555-5555-4555-8555-555555555555",
      workspaceId: WORKSPACE_ID,
      versionNumber: 1,
      workflowKind: "teacher-schedule",
      payload: teacherInput,
      sourceBatchIds: [],
      normalizationWarnings: [],
      updatedAt: FIXED_TIMESTAMP,
    },
    constraints: [],
    schedule: solved.schedule,
  });

  assert.equal(report.isValid, true);
  assert.equal(validationReportSchema.safeParse(report).success, true);
});
