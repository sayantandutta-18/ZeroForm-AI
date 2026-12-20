import assert from "node:assert/strict";
import test from "node:test";
import {
  PERFORMANCE_BUDGETS,
  createSampleCbcsInput,
  createSampleExamSeatingInput,
  createSampleStudentArrangementInput,
  createSampleTeacherScheduleInput,
  deterministicUuid,
  evaluateDatasetBudget,
  paginateRenderItems,
  runBoundedSolverWithCancellation,
} from "../src/server/solver/index.ts";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "44444444-4444-4444-8444-444444444444";
const FIXED_TIMESTAMP = "2026-12-20T11:00:00.000Z";

test("CP-78 representative demo datasets stay within budget and solve well under 500ms", () => {
  const datasets = [
    createSampleCbcsInput(),
    createSampleExamSeatingInput(),
    createSampleStudentArrangementInput(),
    createSampleTeacherScheduleInput(),
  ];

  for (const input of datasets) {
    const budget = evaluateDatasetBudget(input);
    assert.equal(budget.withinBudget, true, JSON.stringify(budget.violations));
    assert.equal(budget.requiresPagination, false);

    const res = runBoundedSolverWithCancellation({
      workspaceId: WORKSPACE_ID,
      versionNumber: 1,
      workflowKind: input.workflowKind,
      input,
      generatedBy: USER_ID,
      generatedAt: FIXED_TIMESTAMP,
    });
    assert.equal(res.schedule.status, "completed");
    assert.ok(res.elapsedMs < 500, `${input.workflowKind} exceeded 500ms: ${res.elapsedMs}ms`);
  }
});

test("CP-78 flags oversized datasets, supports render pagination, and handles AbortSignal cancellation", () => {
  const baseStudents = createSampleStudentArrangementInput();
  const oversizedStudents = {
    ...baseStudents,
    students: Array.from({ length: PERFORMANCE_BUDGETS.dataset.maxStudents + 5 }, (_, idx) => ({
      ...baseStudents.students[0]!,
      id: deterministicUuid("scale-stu", String(idx)),
      studentNumber: `ST-${idx + 1}`,
    })),
  };

  const overBudget = evaluateDatasetBudget(oversizedStudents);
  assert.equal(overBudget.withinBudget, false);
  assert.equal(overBudget.requiresPagination, true);
  assert.equal(overBudget.violations.length, 1);

  // Pagination stays bounded and accurate
  const page2 = paginateRenderItems(oversizedStudents.students, 2, 100);
  assert.equal(page2.page, 2);
  assert.equal(page2.items.length, 100);
  assert.equal(page2.hasPreviousPage, true);
  assert.equal(page2.hasNextPage, true);

  // AbortSignal cancellation returns clean timed_out without partial mutations
  const controller = new AbortController();
  controller.abort();
  const cancelled = runBoundedSolverWithCancellation(
    {
      workspaceId: WORKSPACE_ID,
      versionNumber: 1,
      workflowKind: "course-planner",
      input: createSampleCbcsInput(),
      generatedBy: USER_ID,
      generatedAt: FIXED_TIMESTAMP,
    },
    controller.signal
  );
  assert.equal(cancelled.cancelled, true);
  assert.equal(cancelled.schedule.status, "timed_out");
  assert.equal(cancelled.schedule.assignments.length, 0);

  // Tight iteration bound triggers graceful timeout
  const timedOut = runBoundedSolverWithCancellation({
    workspaceId: WORKSPACE_ID,
    versionNumber: 2,
    workflowKind: "exam-seating",
    input: createSampleExamSeatingInput(),
    maxIterations: 1,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });
  assert.equal(timedOut.schedule.status, "timed_out");
  assert.equal(timedOut.schedule.metadata.timedOut, true);
});
