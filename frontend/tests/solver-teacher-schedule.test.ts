import assert from "node:assert/strict";
import test from "node:test";
import { generatedScheduleSchema, validationReportSchema } from "../src/schemas/index.ts";
import {
  buildTeacherScheduleModel,
  createSampleTeacherScheduleInput,
  deterministicUuid,
  generateTeacherSchedule,
  validateTeacherSchedule,
} from "../src/server/solver/index.ts";
import type { TeachingAssignment } from "../src/types/index.ts";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "44444444-4444-4444-8444-444444444444";
const FIXED_TIMESTAMP = "2026-12-20T08:30:00.000Z";

test("CP-61 generates reproducible, collision-free teacher timetable matching Zod schemas", () => {
  const input = createSampleTeacherScheduleInput();

  const run1 = generateTeacherSchedule({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    input,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });
  const run2 = generateTeacherSchedule({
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
  assert.equal(run1.schedule.output.assignments.length, 5); // 2 + 1 + 2 sessions
  assert.equal(run1.schedule.output.unscheduledRequirementIds.length, 0);

  assert.equal(generatedScheduleSchema.safeParse(run1.schedule).success, true);
  assert.equal(validationReportSchema.safeParse(run1.validation.report).success, true);
});

test("CP-61 preserves locked assignments and enforces workload & availability caps", () => {
  const input = createSampleTeacherScheduleInput();
  const model = buildTeacherScheduleModel(input);
  const reqCs101 = model.requirements.find((r) => r.courseCode === "CS101")!;
  const lh101 = model.rooms.find((r) => r.code === "LH-101")!;
  const wed1 = model.timeSlots.find((s) => s.code === "WED-1")!;

  const locked: TeachingAssignment = {
    assignmentId: deterministicUuid("locked-tch", "cs101-1"),
    requirementId: reqCs101.id,
    facultyId: reqCs101.facultyId,
    courseCode: reqCs101.courseCode,
    classGroup: reqCs101.classGroup,
    roomId: lh101.id,
    slotId: wed1.id,
    isLocked: true,
  };

  const result = generateTeacherSchedule({
    workspaceId: WORKSPACE_ID,
    versionNumber: 2,
    input,
    lockedAssignments: [locked],
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });

  assert.equal(result.schedule.status, "completed");
  const preserved = result.schedule.output.assignments.find(
    (a) => a.assignmentId === locked.assignmentId
  );
  assert.equal(preserved?.isLocked, true);
  assert.equal(preserved?.slotId, wed1.id);

  // Tight maxWeeklyHours = 1 makes 3-session faculty infeasible
  const cappedInput = {
    ...input,
    faculty: input.faculty.map((f) =>
      f.facultyCode === "FAC-SEN" ? { ...f, minWeeklyHours: 0, maxWeeklyHours: 1 } : f
    ),
  };
  const capped = generateTeacherSchedule({
    workspaceId: WORKSPACE_ID,
    versionNumber: 3,
    input: cappedInput,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });
  assert.equal(capped.schedule.status, "infeasible");
  assert.ok(capped.schedule.output.unscheduledRequirementIds.length > 0);
});

test("CP-61 validator catches faculty/room/classGroup overlap, unavailable slot, and consecutive limit", () => {
  const input = createSampleTeacherScheduleInput();
  const model = buildTeacherScheduleModel(input);
  const reqCs101 = model.requirements.find((r) => r.courseCode === "CS101")!;
  const reqCs202L = model.requirements.find((r) => r.courseCode === "CS202L")!;
  const reqMa102 = model.requirements.find((r) => r.courseCode === "MA102")!;
  const lh101 = model.rooms.find((r) => r.code === "LH-101")!;
  const mon1 = model.timeSlots.find((s) => s.code === "MON-1")!;
  const mon2 = model.timeSlots.find((s) => s.code === "MON-2")!;
  const thu1 = model.timeSlots.find((s) => s.code === "THU-1")!; // Dr. Sen unavailable on THU-1

  const badAssignments: TeachingAssignment[] = [
    {
      assignmentId: deterministicUuid("bad-t", "1"),
      requirementId: reqCs101.id,
      facultyId: reqCs101.facultyId,
      courseCode: reqCs101.courseCode,
      classGroup: reqCs101.classGroup,
      roomId: lh101.id,
      slotId: mon1.id,
      isLocked: false,
    },
    {
      assignmentId: deterministicUuid("bad-t", "2"),
      requirementId: reqCs202L.id,
      facultyId: reqCs202L.facultyId, // same faculty!
      courseCode: reqCs202L.courseCode,
      classGroup: reqCs202L.classGroup, // same class group!
      roomId: lh101.id, // same room & slot! + missing lab capability
      slotId: mon1.id,
      isLocked: false,
    },
    {
      assignmentId: deterministicUuid("bad-t", "3"),
      requirementId: reqCs101.id,
      facultyId: reqCs101.facultyId,
      courseCode: reqCs101.courseCode,
      classGroup: reqCs101.classGroup,
      roomId: lh101.id,
      slotId: mon2.id,
      isLocked: false,
    },
    {
      assignmentId: deterministicUuid("bad-t", "4"),
      requirementId: reqCs101.id,
      facultyId: reqCs101.facultyId,
      courseCode: reqCs101.courseCode,
      classGroup: reqCs101.classGroup,
      roomId: lh101.id,
      slotId: thu1.id, // unavailable for FAC-SEN
      isLocked: false,
    },
    {
      assignmentId: deterministicUuid("bad-t", "5"),
      requirementId: reqMa102.id,
      facultyId: reqMa102.facultyId,
      courseCode: reqMa102.courseCode,
      classGroup: reqMa102.classGroup,
      roomId: lh101.id,
      slotId: thu1.id,
      isLocked: false,
    },
  ];

  // Force maxConsecutiveHours=1 so MON-1 + MON-2 triggers consecutive violation
  const outcome = validateTeacherSchedule({
    workspaceId: WORKSPACE_ID,
    versionNumber: 4,
    input: {
      ...input,
      faculty: input.faculty.map((f) =>
        f.facultyCode === "FAC-SEN" ? { ...f, maxConsecutiveHours: 1, maxWeeklyHours: 2 } : f
      ),
    },
    output: {
      workflowKind: "teacher-schedule",
      assignments: badAssignments,
      unscheduledRequirementIds: [],
    },
    validatedAt: FIXED_TIMESTAMP,
  });

  assert.equal(outcome.isValid, false);
  const codes = new Set(outcome.findings.map((f) => f.ruleCode));
  assert.equal(codes.has("SYS_ROOM_CAPABILITY"), true);
  assert.equal(codes.has("SYS_ROOM_TIME_OVERLAP"), true);
  assert.equal(codes.has("TCH_FACULTY_OVERLAP"), true);
  assert.equal(codes.has("TCH_CLASS_GROUP_OVERLAP"), true);
  assert.equal(codes.has("TCH_FACULTY_UNAVAILABLE"), true);
  assert.equal(codes.has("TCH_MAX_WEEKLY_HOURS"), true);
  assert.equal(codes.has("TCH_MAX_CONSECUTIVE_HOURS"), true);
  assert.equal(codes.has("TCH_REQUIREMENT_UNSCHEDULED"), true);
});
