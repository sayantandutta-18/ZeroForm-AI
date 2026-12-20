import assert from "node:assert/strict";
import test from "node:test";
import { coursePlannerInputSchema } from "../src/schemas/index.ts";
import {
  buildCbcsPlannerModel,
  computePlannedCredits,
  createSampleCbcsInput,
  detectPrerequisiteCycles,
  deterministicUuid,
  isDecimalCredit,
  roundCredits,
  validateCbcsModelCompleteness,
} from "../src/server/solver/index.ts";
import type { CoursePlacement } from "../src/types/index.ts";

test("CP-53 sample CBCS fixture satisfies Zod coursePlannerInputPayloadSchema and completeness", () => {
  const input = createSampleCbcsInput();
  const parsed = coursePlannerInputSchema.safeParse(input);
  assert.equal(parsed.success, true, parsed.success ? "" : JSON.stringify(parsed.error.issues));

  const completeness = validateCbcsModelCompleteness(input, {
    prerequisites: [
      { courseCode: "CS201", requiresCourseCodes: ["CS101"] },
      { courseCode: "CS202L", requiresCourseCodes: ["CS101"] },
    ],
    studentSelections: [
      {
        studentId: deterministicUuid("demo-student", "S001"),
        selectedCourseCodes: ["CS101", "MA102"],
      },
    ],
  });
  assert.equal(completeness.isComplete, true, JSON.stringify(completeness.issues));
  assert.equal(completeness.issues.length, 0);

  const model = buildCbcsPlannerModel(input);
  assert.equal(model.totalAvailableCredits, 15);
  assert.equal(model.totalExpectedEnrollment, 235);
  const labCourse = model.courseByCode.get("CS202L");
  assert.ok(labCourse);
  const labCompatible = model.compatibleRoomIdsByCourseId.get(labCourse.id) ?? [];
  assert.equal(labCompatible.length, 1);
  assert.equal(model.roomById.get(labCompatible[0] ?? "")?.code, "LAB-201");
});

test("CP-53 detects incomplete payloads, duplicate IDs, decimal credits, and incompatible rooms", () => {
  const incomplete = validateCbcsModelCompleteness({
    workflowKind: "course-planner",
    academicTerm: "   ",
    creditPolicy: {
      minCredits: 20,
      maxCredits: 10,
      allowDecimalCredits: false,
    },
    courses: [],
    rooms: [],
    timeSlots: [],
  });

  assert.equal(incomplete.isComplete, false);
  const codes = new Set(incomplete.issues.map((i) => i.code));
  assert.equal(codes.has("MISSING_ACADEMIC_TERM"), true);
  assert.equal(codes.has("EMPTY_COURSES"), true);
  assert.equal(codes.has("EMPTY_ROOMS"), true);
  assert.equal(codes.has("EMPTY_TIME_SLOTS"), true);
  assert.equal(codes.has("INVALID_CREDIT_POLICY"), true);

  const base = createSampleCbcsInput();
  const firstCourse = base.courses[0];
  assert.ok(firstCourse);
  const mutated = {
    ...base,
    courses: [
      firstCourse,
      { ...firstCourse }, // duplicate ID
      {
        ...firstCourse,
        id: deterministicUuid("demo-course", "DECIMAL-1"),
        code: "DEC101",
        credits: 2.5,
        expectedEnrollment: 500, // exceeds all rooms
        requiredCapabilities: ["cleanroom"],
      },
    ],
  };

  const result = validateCbcsModelCompleteness(mutated);
  assert.equal(result.isComplete, false);
  const mutatedCodes = new Set(result.issues.map((i) => i.code));
  assert.equal(mutatedCodes.has("DUPLICATE_COURSE_ID"), true);
  assert.equal(mutatedCodes.has("DECIMAL_CREDIT_DISALLOWED"), true);
  assert.equal(mutatedCodes.has("NO_COMPATIBLE_ROOM"), true);
});

test("CP-53 detects unknown prerequisites, prerequisite cycles, and unknown student selections", () => {
  const input = createSampleCbcsInput();
  const cycles = detectPrerequisiteCycles(
    new Map([
      ["CS101", ["CS201"]],
      ["CS201", ["CS202L"]],
      ["CS202L", ["CS101"]],
    ])
  );
  assert.equal(cycles.length, 1);

  const check = validateCbcsModelCompleteness(input, {
    prerequisites: [
      { courseCode: "CS101", requiresCourseCodes: ["CS201", "ZZ999"] },
      { courseCode: "CS201", requiresCourseCodes: ["CS101"] },
    ],
    studentSelections: [
      {
        studentId: deterministicUuid("demo-student", "S002"),
        selectedCourseCodes: ["CS101", "NOPE101"],
      },
    ],
  });

  assert.equal(check.isComplete, false);
  const codes = new Set(check.issues.map((i) => i.code));
  assert.equal(codes.has("UNKNOWN_PREREQUISITE"), true);
  assert.equal(codes.has("PREREQUISITE_CYCLE"), true);
  assert.equal(codes.has("UNKNOWN_SELECTED_COURSE"), true);
});

test("CP-53 computes credits without floating-point drift", () => {
  assert.equal(isDecimalCredit(3), false);
  assert.equal(isDecimalCredit(3.5), true);
  assert.equal(roundCredits(0.1 + 0.2), 0.3);

  const input = createSampleCbcsInput();
  const model = buildCbcsPlannerModel(input);
  const cs101 = model.courseByCode.get("CS101");
  const ma102 = model.courseByCode.get("MA102");
  const room = model.rooms[0];
  const slot = model.timeSlots[0];
  assert.ok(cs101 && ma102 && room && slot);

  const placements: CoursePlacement[] = [
    {
      assignmentId: deterministicUuid("assign", "1"),
      courseId: cs101.id,
      courseCode: cs101.code,
      section: "A",
      roomId: room.id,
      slotId: slot.id,
      enrolledCount: cs101.expectedEnrollment,
      isLocked: false,
    },
    {
      assignmentId: deterministicUuid("assign", "2"),
      courseId: ma102.id,
      courseCode: ma102.code,
      section: "A",
      roomId: room.id,
      slotId: slot.id,
      enrolledCount: ma102.expectedEnrollment,
      isLocked: false,
    },
  ];

  assert.equal(computePlannedCredits(placements, model.courseById), 7);
});
