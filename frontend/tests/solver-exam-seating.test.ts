import assert from "node:assert/strict";
import test from "node:test";
import { generatedScheduleSchema, validationReportSchema } from "../src/schemas/index.ts";
import {
  buildExamSeatingModel,
  createSampleExamSeatingInput,
  deterministicUuid,
  generateExamSeating,
  validateExamSeating,
} from "../src/server/solver/index.ts";
import type { ExamSeatAllocation } from "../src/types/index.ts";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "44444444-4444-4444-8444-444444444444";
const FIXED_TIMESTAMP = "2026-12-20T08:00:00.000Z";

test("CP-57 generates reproducible, valid, separated exam seating matching Zod schemas", () => {
  const input = createSampleExamSeatingInput();

  const run1 = generateExamSeating({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    input,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });
  const run2 = generateExamSeating({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    input,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });

  assert.deepEqual(run1, run2);
  assert.equal(run1.schedule.status, "completed");
  assert.equal(run1.schedule.hardConstraintsPassed, true);
  assert.equal(run1.validation.isValid, true);
  assert.equal(run1.schedule.output.allocations.length, 6);
  assert.equal(run1.schedule.output.unseatedCandidateIds.length, 0);

  // Verify accessible candidate EX-001 got an accessible seat
  const model = buildExamSeatingModel(input);
  const ex001 = run1.schedule.output.allocations.find((a) => a.candidateNumber === "EX-001");
  assert.ok(ex001);
  assert.equal(model.seatById.get(ex001.seatId)?.isAccessible, true);

  assert.equal(generatedScheduleSchema.safeParse(run1.schedule).success, true);
  assert.equal(validationReportSchema.safeParse(run1.validation.report).success, true);
});

test("CP-57 preserves locked allocations and respects blocked & over-capacity rooms", () => {
  const input = createSampleExamSeatingInput();
  const model = buildExamSeatingModel(input);
  const hallA = model.rooms.find((r) => r.code === "HALL-A")!;
  const lockedSeat = hallA.seats.find((s) => s.label === "R1C1")!;
  const ex001 = model.candidates.find((c) => c.candidateNumber === "EX-001")!;

  const locked: ExamSeatAllocation = {
    assignmentId: deterministicUuid("locked-exam", "EX-001"),
    candidateId: ex001.id,
    candidateNumber: ex001.candidateNumber,
    roomId: hallA.id,
    seatId: lockedSeat.id,
    seatLabel: lockedSeat.label,
    isLocked: true,
  };

  const result = generateExamSeating({
    workspaceId: WORKSPACE_ID,
    versionNumber: 2,
    input,
    lockedAllocations: [locked],
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });

  assert.equal(result.schedule.status, "completed");
  const allocatedEx001 = result.schedule.output.allocations.find(
    (a) => a.candidateNumber === "EX-001"
  );
  assert.equal(allocatedEx001?.isLocked, true);
  assert.equal(allocatedEx001?.seatId, lockedSeat.id);

  // Over-capacity / minimumSeatGap infeasibility
  const tightInput = {
    ...input,
    policy: {
      enforceCohortAlternation: true,
      enforceCourseSeparation: true,
      minimumSeatGap: 2,
    },
    rooms: [hallA],
  };
  const infeasible = generateExamSeating({
    workspaceId: WORKSPACE_ID,
    versionNumber: 3,
    input: tightInput,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });

  assert.equal(infeasible.schedule.status, "infeasible");
  assert.ok(infeasible.schedule.output.unseatedCandidateIds.length > 0);
  assert.equal(
    infeasible.validation.findings.some((f) => f.ruleCode === "EXAM_CANDIDATE_UNSEATED"),
    true
  );
});

test("CP-57 validator catches duplicate seat/candidate, blocked seat, non-accessible, and separation violations", () => {
  const input = createSampleExamSeatingInput();
  const model = buildExamSeatingModel(input);
  const hallA = model.rooms.find((r) => r.code === "HALL-A")!;
  const blockedSeat = hallA.seats.find((s) => s.label === "R2C3")!;
  const r1c2 = hallA.seats.find((s) => s.label === "R1C2")!;
  const r1c3 = hallA.seats.find((s) => s.label === "R1C3")!;

  const ex001 = model.candidates.find((c) => c.candidateNumber === "EX-001")!; // accessible, 2026-A, CS101
  const ex003 = model.candidates.find((c) => c.candidateNumber === "EX-003")!; // 2026-A, CS101

  const allocations: ExamSeatAllocation[] = [
    {
      assignmentId: deterministicUuid("e", "1"),
      candidateId: ex001.id,
      candidateNumber: ex001.candidateNumber,
      roomId: hallA.id,
      seatId: r1c2.id, // NOT accessible
      seatLabel: r1c2.label,
      isLocked: false,
    },
    {
      assignmentId: deterministicUuid("e", "2"),
      candidateId: ex003.id,
      candidateNumber: ex003.candidateNumber,
      roomId: hallA.id,
      seatId: r1c3.id, // adjacent to ex001 (same cohort & course!)
      seatLabel: r1c3.label,
      isLocked: false,
    },
    {
      assignmentId: deterministicUuid("e", "3"),
      candidateId: ex003.id, // duplicate candidate
      candidateNumber: ex003.candidateNumber,
      roomId: hallA.id,
      seatId: blockedSeat.id, // blocked seat
      seatLabel: blockedSeat.label,
      isLocked: false,
    },
    {
      assignmentId: deterministicUuid("e", "4"),
      candidateId: model.candidates.find((c) => c.candidateNumber === "EX-002")!.id,
      candidateNumber: "EX-002",
      roomId: hallA.id,
      seatId: r1c2.id, // duplicate seat
      seatLabel: r1c2.label,
      isLocked: false,
    },
  ];

  const outcome = validateExamSeating({
    workspaceId: WORKSPACE_ID,
    versionNumber: 4,
    input: {
      ...input,
      policy: { ...input.policy, minimumSeatGap: 1 },
    },
    output: {
      workflowKind: "exam-seating",
      allocations,
      unseatedCandidateIds: [],
    },
    validatedAt: FIXED_TIMESTAMP,
  });

  assert.equal(outcome.isValid, false);
  const codes = new Set(outcome.findings.map((f) => f.ruleCode));
  assert.equal(codes.has("EXAM_SEAT_UNIQUE"), true);
  assert.equal(codes.has("EXAM_CANDIDATE_UNIQUE"), true);
  assert.equal(codes.has("EXAM_SEAT_BLOCKED"), true);
  assert.equal(codes.has("EXAM_ACCESSIBLE_SEAT"), true);
  assert.equal(codes.has("EXAM_COHORT_ALTERNATION"), true);
  assert.equal(codes.has("EXAM_COURSE_SEPARATION"), true);
  assert.equal(codes.has("EXAM_MIN_SEAT_GAP"), true);
  assert.equal(codes.has("EXAM_CANDIDATE_UNSEATED"), true);
});
