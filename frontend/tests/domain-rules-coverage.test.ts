import assert from "node:assert/strict";
import test from "node:test";
import {
  approveWorkspaceRequestSchema,
  constraintRuleSchema,
  generateScheduleRequestSchema,
  moveAssignmentRequestSchema,
} from "../src/schemas/index.ts";
import {
  CONSTRAINT_RULE_CATALOGUE,
  ManualEditError,
  applyManualAssignmentMove,
  areIntervalsAdjacent,
  buildDateRange,
  buildTimeInterval,
  checkRuleCatalogueIntegrity,
  createSampleCbcsInput,
  createSampleExamSeatingInput,
  deterministicUuid,
  doIntervalsOverlap,
  evaluateRules,
  getZonedLocalDateTime,
  solveWorkflow,
  validateWorkflowSchedule,
  type RuleEvaluator,
} from "../src/server/solver/index.ts";
import type { ConstraintRule, ExamSeatingOutputPayload } from "../src/types/index.ts";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "44444444-4444-4444-8444-444444444444";
const FIXED_TIMESTAMP = "2026-12-20T11:30:00.000Z";

test("CP-80 schema boundary and negative tests for constraint, move, generate, and approve DTOs", () => {
  // Valid constraint rule
  const validRule: ConstraintRule = {
    id: deterministicUuid("cp80-rule", "1"),
    workspaceId: WORKSPACE_ID,
    workflowKind: "course-planner",
    code: "CBCS_BALANCED_DAY_SPREAD",
    category: "preference",
    label: "Spread courses across week",
    severity: "soft",
    weight: 25,
    parameters: { targetPerDay: 2 },
    sourceType: "manual",
    confirmationStatus: "confirmed",
    confirmedBy: USER_ID,
    confirmedAt: FIXED_TIMESTAMP,
    isEnabled: true,
  };
  assert.equal(constraintRuleSchema.safeParse(validRule).success, true);

  // Negative: weight > 1000 rejected
  assert.equal(constraintRuleSchema.safeParse({ ...validRule, weight: 1001 }).success, false);

  // Generate request bounds: min/max iterations and timeoutMs
  assert.equal(
    generateScheduleRequestSchema.safeParse({
      expectedVersion: 1,
      preserveLockedAssignments: true,
      maxIterations: 1,
      timeoutMs: 50,
    }).success,
    true
  );
  assert.equal(
    generateScheduleRequestSchema.safeParse({
      expectedVersion: 1,
      maxIterations: 0,
      timeoutMs: 49,
    }).success,
    false
  );

  // Move assignment request rejects invalid UUID
  assert.equal(
    moveAssignmentRequestSchema.safeParse({
      expectedVersion: 1,
      assignmentId: "not-a-uuid",
      destination: { resourceId: WORKSPACE_ID, slotId: null },
    }).success,
    false
  );

  // Approve request rejects empty reason
  assert.equal(
    approveWorkspaceRequestSchema.safeParse({
      expectedVersion: 1,
      decision: "approved",
      reason: "   ",
    }).success,
    false
  );
});

test("CP-80 time utility boundary and error branches", () => {
  // 23:59 -> 00:01 overnight wrap (2 minutes)
  const midnightWrap = buildTimeInterval("23:59", "00:01");
  assert.equal(midnightWrap.isOvernight, true);
  assert.equal(midnightWrap.durationMinutes, 2);

  // 00:00 -> 23:59 full day minus 1 minute
  const fullDay = buildTimeInterval("00:00", "23:59");
  assert.equal(fullDay.isOvernight, false);
  assert.equal(fullDay.durationMinutes, 1439);

  // Touching at 23:59 is adjacent, not overlapping
  const late = buildTimeInterval("23:00", "23:59");
  assert.equal(areIntervalsAdjacent(late, midnightWrap), true);
  assert.equal(doIntervalsOverlap(late, midnightWrap), false);

  // Single-day DateRange has dayCount === 1
  const singleDay = buildDateRange("2026-12-20", "2026-12-20");
  assert.equal(singleDay.dayCount, 1);

  // Invalid timezone throws explicit error
  assert.throws(() => getZonedLocalDateTime(FIXED_TIMESTAMP, "Mars/Olympus_Mons"), /Invalid IANA/);
});

test("CP-80 constraint catalogue completeness and custom weight override evaluation", () => {
  const integrity = checkRuleCatalogueIntegrity();
  assert.equal(integrity.isValid, true);
  assert.ok(CONSTRAINT_RULE_CATALOGUE.length >= 40);

  const evaluators: Record<string, RuleEvaluator<{ trigger: boolean }>> = {
    CBCS_BALANCED_DAY_SPREAD: (data, _rule, def) =>
      data.trigger
        ? [
            {
              ruleCode: def.code,
              entityRefs: [WORKSPACE_ID],
              message: "Spread warning.",
              explanation: "Monday exceeded target.",
            },
          ]
        : [],
  };

  const overrideRule: ConstraintRule = {
    id: deterministicUuid("cp80-rule", "override"),
    workspaceId: WORKSPACE_ID,
    workflowKind: "course-planner",
    code: "CBCS_BALANCED_DAY_SPREAD",
    category: "preference",
    label: "Custom Weight",
    severity: "soft",
    weight: 75,
    parameters: {},
    sourceType: "manual",
    confirmationStatus: "confirmed",
    confirmedBy: USER_ID,
    confirmedAt: FIXED_TIMESTAMP,
    isEnabled: true,
  };

  const outcome = evaluateRules(
    {
      workspaceId: WORKSPACE_ID,
      versionNumber: 1,
      workflowKind: "course-planner",
      rules: [overrideRule],
      data: { trigger: true },
      validatedAt: FIXED_TIMESTAMP,
      baselineSoftScore: 500,
    },
    evaluators
  );
  assert.equal(outcome.softScore, 425);
  assert.equal(outcome.isValid, true);
});

test("CP-80 solver error branches for workflow mismatch and invalid manual move destinations", () => {
  const cbcsInput = createSampleCbcsInput();
  const examInput = createSampleExamSeatingInput();

  // Mismatched input vs workflowKind in validateWorkflowSchedule
  const mismatch = validateWorkflowSchedule({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    workflowKind: "exam-seating",
    input: cbcsInput,
    output: null,
    validatedAt: FIXED_TIMESTAMP,
  });
  assert.equal(mismatch.report.isValid, false);
  assert.equal(mismatch.outcome, null);

  // Manual move error: SLOT_REQUIRED for course-planner
  const cbcsSolved = solveWorkflow({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    workflowKind: "course-planner",
    input: cbcsInput,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });
  assert.throws(
    () =>
      applyManualAssignmentMove({
        schedule: cbcsSolved.schedule,
        input: cbcsInput,
        assignmentId: cbcsSolved.schedule.assignments[0]!.id,
        destination: { resourceId: WORKSPACE_ID, slotId: null },
        validatedAt: FIXED_TIMESTAMP,
      }),
    (err: unknown) => err instanceof ManualEditError && err.code === "SLOT_REQUIRED"
  );

  // Manual move error: WORKFLOW_MISMATCH
  assert.throws(
    () =>
      applyManualAssignmentMove({
        schedule: cbcsSolved.schedule,
        input: examInput,
        assignmentId: cbcsSolved.schedule.assignments[0]!.id,
        destination: { resourceId: WORKSPACE_ID, slotId: null },
        validatedAt: FIXED_TIMESTAMP,
      }),
    (err: unknown) => err instanceof ManualEditError && err.code === "WORKFLOW_MISMATCH"
  );

  // Manual move error: DESTINATION_NOT_FOUND for exam-seating
  const examSolved = solveWorkflow({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    workflowKind: "exam-seating",
    input: examInput,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });
  const firstExamAlloc = (examSolved.schedule.output as ExamSeatingOutputPayload).allocations[0]!;
  assert.throws(
    () =>
      applyManualAssignmentMove({
        schedule: examSolved.schedule,
        input: examInput,
        assignmentId: firstExamAlloc.assignmentId,
        destination: {
          resourceId: "99999999-9999-4999-8999-999999999999",
          slotId: null,
        },
        validatedAt: FIXED_TIMESTAMP,
      }),
    (err: unknown) => err instanceof ManualEditError && err.code === "DESTINATION_NOT_FOUND"
  );
});
