import assert from "node:assert/strict";
import test from "node:test";
import { generatedScheduleSchema } from "../src/schemas/index.ts";
import {
  benchmarkSolverWorkflow,
  createDeterministicSolverPort,
  createSampleCbcsInput,
  createSampleExamSeatingInput,
  createSampleStudentArrangementInput,
  createSampleTeacherScheduleInput,
  solveWorkflow,
} from "../src/server/solver/index.ts";
import type { Workspace } from "../src/types/index.ts";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const INSTITUTION_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "44444444-4444-4444-8444-444444444444";
const FIXED_TIMESTAMP = "2026-12-20T09:00:00.000Z";

test("CP-62 solveWorkflow dispatches deterministically across all four workflows", () => {
  const cases = [
    { kind: "course-planner" as const, input: createSampleCbcsInput() },
    { kind: "exam-seating" as const, input: createSampleExamSeatingInput() },
    { kind: "student-arrangement" as const, input: createSampleStudentArrangementInput() },
    { kind: "teacher-schedule" as const, input: createSampleTeacherScheduleInput() },
  ];

  for (const item of cases) {
    const run1 = solveWorkflow({
      workspaceId: WORKSPACE_ID,
      versionNumber: 1,
      workflowKind: item.kind,
      input: item.input,
      generatedBy: USER_ID,
      generatedAt: FIXED_TIMESTAMP,
    });
    const run2 = solveWorkflow({
      workspaceId: WORKSPACE_ID,
      versionNumber: 1,
      workflowKind: item.kind,
      input: item.input,
      generatedBy: USER_ID,
      generatedAt: FIXED_TIMESTAMP,
    });

    assert.deepEqual(run1, run2);
    assert.equal(run1.schedule.status, "completed");
    assert.equal(run1.schedule.hardConstraintsPassed, true);
    assert.equal(
      generatedScheduleSchema.safeParse(run1.schedule).success,
      true,
      `Schema failed for ${item.kind}`
    );

    const bench = benchmarkSolverWorkflow({
      workspaceId: WORKSPACE_ID,
      versionNumber: 1,
      workflowKind: item.kind,
      input: item.input,
      generatedBy: USER_ID,
      generatedAt: FIXED_TIMESTAMP,
    });
    assert.equal(bench.status, "completed");
    assert.ok(bench.elapsedMs < 1000, `Benchmark for ${item.kind} took ${bench.elapsedMs}ms`);
  }
});

test("CP-62 preserves locked assignments across regeneration and supports cancellation & timeout", () => {
  const input = createSampleCbcsInput();
  const initial = solveWorkflow({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    workflowKind: "course-planner",
    input,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });

  // Lock the first placement on a copy of the schedule
  const lockedSchedule = {
    ...initial.schedule,
    output: {
      ...initial.schedule.output,
      placements: (
        initial.schedule.output as Extract<
          typeof initial.schedule.output,
          { workflowKind: "course-planner" }
        >
      ).placements.map((p, idx) => (idx === 0 ? { ...p, isLocked: true } : p)),
    },
  };

  const regenerated = solveWorkflow({
    workspaceId: WORKSPACE_ID,
    versionNumber: 2,
    workflowKind: "course-planner",
    input,
    previousSchedule: lockedSchedule,
    preserveLockedAssignments: true,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });
  assert.equal(regenerated.lockedPreservedCount, 1);
  assert.equal(regenerated.schedule.status, "completed");

  // Cancellation check
  const cancelled = solveWorkflow({
    workspaceId: WORKSPACE_ID,
    versionNumber: 3,
    workflowKind: "course-planner",
    input,
    cancelled: true,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });
  assert.equal(cancelled.cancelled, true);
  assert.equal(cancelled.schedule.status, "timed_out");
  assert.equal(cancelled.schedule.metadata.timedOut, true);
  assert.equal(generatedScheduleSchema.safeParse(cancelled.schedule).success, true);

  // Iteration budget check
  const bounded = solveWorkflow({
    workspaceId: WORKSPACE_ID,
    versionNumber: 4,
    workflowKind: "exam-seating",
    input: createSampleExamSeatingInput(),
    maxIterations: 2,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });
  assert.equal(bounded.schedule.status, "timed_out");
  assert.equal(bounded.schedule.metadata.timedOut, true);
});

test("CP-62 createDeterministicSolverPort conforms to Laptop 2 SolverPort contract", async () => {
  const port = createDeterministicSolverPort();
  const workspace: Workspace = {
    id: WORKSPACE_ID,
    institutionId: INSTITUTION_ID,
    ownerUserId: USER_ID,
    workflowKind: "student-arrangement",
    title: "Capstone Teams",
    status: "READY_TO_SOLVE",
    currentVersion: 1,
    publishedVersion: null,
    isDemo: true,
    createdAt: FIXED_TIMESTAMP,
    updatedAt: FIXED_TIMESTAMP,
    archivedAt: null,
  };

  const schedule = await port.solve({
    workspace,
    versionNumber: 1,
    dataset: {
      id: "55555555-5555-4555-8555-555555555555",
      workspaceId: WORKSPACE_ID,
      versionNumber: 1,
      workflowKind: "student-arrangement",
      payload: createSampleStudentArrangementInput(),
      sourceBatchIds: [],
      normalizationWarnings: [],
      updatedAt: FIXED_TIMESTAMP,
    },
    constraints: [],
    preserveLockedAssignments: true,
    maxIterations: 5000,
    timeoutMs: 3000,
    actorId: USER_ID,
  });

  assert.equal(schedule.status, "completed");
  assert.equal(schedule.hardConstraintsPassed, true);
  assert.equal(generatedScheduleSchema.safeParse(schedule).success, true);
});
