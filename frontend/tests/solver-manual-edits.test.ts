import assert from "node:assert/strict";
import test from "node:test";
import { generatedScheduleSchema, validationReportSchema } from "../src/schemas/index.ts";
import {
  ManualEditError,
  applyManualAssignmentMove,
  buildCbcsPlannerModel,
  buildExamSeatingModel,
  buildTeacherScheduleModel,
  createSampleCbcsInput,
  createSampleExamSeatingInput,
  createSampleStudentArrangementInput,
  createSampleTeacherScheduleInput,
  safeRegenerateAroundLocks,
  solveWorkflow,
  toggleAssignmentLock,
} from "../src/server/solver/index.ts";
import type {
  CoursePlannerOutputPayload,
  ExamSeatingOutputPayload,
  StudentArrangementOutputPayload,
  TeacherScheduleOutputPayload,
} from "../src/types/index.ts";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "44444444-4444-4444-8444-444444444444";
const FIXED_TIMESTAMP = "2026-12-20T10:00:00.000Z";

test("CP-64 CBCS edit-lock-regenerate-revalidate flags invalid move and preserves valid locked move", () => {
  const input = createSampleCbcsInput();
  const model = buildCbcsPlannerModel(input);
  const initial = solveWorkflow({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    workflowKind: "course-planner",
    input,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });

  const out = initial.schedule.output as CoursePlannerOutputPayload;
  const target = out.placements[0]!;
  const other = out.placements[1]!;

  // Invalid move: collide target with `other` in the same room and slot
  const invalidMove = applyManualAssignmentMove({
    schedule: initial.schedule,
    input,
    assignmentId: target.assignmentId,
    destination: { resourceId: other.roomId, slotId: other.slotId },
    lockAfterMove: true,
    validatedAt: FIXED_TIMESTAMP,
  });
  assert.equal(invalidMove.hardConstraintsPassed, false);
  assert.equal(invalidMove.validationView.counts.error >= 1, true);
  assert.equal(validationReportSchema.safeParse(invalidMove.validationReport).success, true);

  // Valid move: move HS104 to LH-101 on THU-1, lock it, and regenerate
  const hs104 = out.placements.find((p) => p.courseCode === "HS104")!;
  const lh101 = model.rooms.find((r) => r.code === "LH-101")!;
  const thu1 = model.timeSlots.find((s) => s.code === "THU-1")!;

  const validMove = applyManualAssignmentMove({
    schedule: initial.schedule,
    input,
    assignmentId: hs104.assignmentId,
    destination: { resourceId: lh101.id, slotId: thu1.id },
    lockAfterMove: true,
    validatedAt: FIXED_TIMESTAMP,
  });
  assert.equal(validMove.hardConstraintsPassed, true);

  const regen = safeRegenerateAroundLocks({
    workspaceId: WORKSPACE_ID,
    versionNumber: 2,
    input,
    previousSchedule: validMove.schedule,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });
  assert.equal(regen.lockedPreservedCount, 1);
  assert.equal(regen.schedule.status, "completed");
  const preserved = (regen.schedule.output as CoursePlannerOutputPayload).placements.find(
    (p) => p.courseCode === "HS104"
  );
  assert.equal(preserved?.isLocked, true);
  assert.equal(preserved?.roomId, lh101.id);
  assert.equal(preserved?.slotId, thu1.id);
});

test("CP-64 Exam Seating edit-lock-regenerate-revalidate flags blocked seat and preserves valid move", () => {
  const input = createSampleExamSeatingInput();
  const model = buildExamSeatingModel(input);
  const hallA = model.rooms.find((r) => r.code === "HALL-A")!;
  const blockedSeat = hallA.seats.find((s) => s.isBlocked)!;

  const initial = solveWorkflow({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    workflowKind: "exam-seating",
    input,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });

  const out = initial.schedule.output as ExamSeatingOutputPayload;
  const ex002 = out.allocations.find((a) => a.candidateNumber === "EX-002")!;

  // Move to blocked seat -> explicitly flagged!
  const invalidMove = applyManualAssignmentMove({
    schedule: initial.schedule,
    input,
    assignmentId: ex002.assignmentId,
    destination: { resourceId: hallA.id, slotId: null, seatId: blockedSeat.id },
    lockAfterMove: true,
    validatedAt: FIXED_TIMESTAMP,
  });
  assert.equal(invalidMove.hardConstraintsPassed, false);
  assert.equal(
    invalidMove.validationReport.findings.some((f) => f.ruleCode === "EXAM_SEAT_BLOCKED"),
    true
  );

  // Lock valid EX-001 allocation and regenerate
  const ex001 = out.allocations.find((a) => a.candidateNumber === "EX-001")!;
  const locked = toggleAssignmentLock(initial.schedule, ex001.assignmentId, true);
  const regen = safeRegenerateAroundLocks({
    workspaceId: WORKSPACE_ID,
    versionNumber: 2,
    input,
    previousSchedule: locked,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });
  assert.equal(regen.lockedPreservedCount, 1);
  assert.equal(regen.schedule.status, "completed");
});

test("CP-64 Student Arrangement edit-lock-regenerate-revalidate updates team skills & flags size violations", () => {
  const input = createSampleStudentArrangementInput();
  const initial = solveWorkflow({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    workflowKind: "student-arrangement",
    input,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });

  const out = initial.schedule.output as StudentArrangementOutputPayload;
  const [team1, team2] = out.teams;
  assert.ok(team1 && team2);

  // Move one student from team1 to team2 -> team2 becomes 5 (> maxSize 4) -> flagged!
  const firstAssign = initial.schedule.assignments.find((a) => a.resourceId === team1.teamId)!;
  const moved = applyManualAssignmentMove({
    schedule: initial.schedule,
    input,
    assignmentId: firstAssign.id,
    destination: { resourceId: team2.teamId, slotId: null },
    lockAfterMove: true,
    validatedAt: FIXED_TIMESTAMP,
  });
  assert.equal(moved.hardConstraintsPassed, false);
  assert.equal(
    moved.validationReport.findings.some((f) => f.ruleCode === "STU_TEAM_SIZE_MAX"),
    true
  );

  // Lock team1 on initial valid schedule and regenerate
  const locked = toggleAssignmentLock(initial.schedule, team1.teamId, true);
  const regen = safeRegenerateAroundLocks({
    workspaceId: WORKSPACE_ID,
    versionNumber: 2,
    input,
    previousSchedule: locked,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });
  assert.equal(regen.lockedPreservedCount, 1);
  assert.equal(regen.schedule.status, "completed");
});

test("CP-64 Teacher Schedule edit-lock-regenerate-revalidate flags unavailable slot and preserves locked move", () => {
  const input = createSampleTeacherScheduleInput();
  const model = buildTeacherScheduleModel(input);
  const lh101 = model.rooms.find((r) => r.code === "LH-101")!;
  const thu1 = model.timeSlots.find((s) => s.code === "THU-1")!; // FAC-SEN unavailable

  const initial = solveWorkflow({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    workflowKind: "teacher-schedule",
    input,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });

  const out = initial.schedule.output as TeacherScheduleOutputPayload;
  const drSenAssign = out.assignments.find((a) => a.courseCode === "CS101")!;

  // Move Dr. Sen to THU-1 -> flagged as TCH_FACULTY_UNAVAILABLE
  const invalidMove = applyManualAssignmentMove({
    schedule: initial.schedule,
    input,
    assignmentId: drSenAssign.assignmentId,
    destination: { resourceId: lh101.id, slotId: thu1.id },
    lockAfterMove: true,
    validatedAt: FIXED_TIMESTAMP,
  });
  assert.equal(invalidMove.hardConstraintsPassed, false);
  assert.equal(
    invalidMove.validationReport.findings.some((f) => f.ruleCode === "TCH_FACULTY_UNAVAILABLE"),
    true
  );

  // Lock valid assignment and regenerate
  const locked = toggleAssignmentLock(initial.schedule, drSenAssign.assignmentId, true);
  const regen = safeRegenerateAroundLocks({
    workspaceId: WORKSPACE_ID,
    versionNumber: 2,
    input,
    previousSchedule: locked,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });
  assert.equal(regen.lockedPreservedCount, 1);
  assert.equal(regen.schedule.status, "completed");
  assert.equal(generatedScheduleSchema.safeParse(regen.schedule).success, true);

  assert.throws(
    () => toggleAssignmentLock(initial.schedule, "99999999-9999-4999-8999-999999999999", true),
    ManualEditError
  );
});
