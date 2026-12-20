import assert from "node:assert/strict";
import test from "node:test";
import { generatedScheduleSchema } from "../src/schemas/index.ts";
import {
  buildCbcsPlannerModel,
  createSampleCbcsInput,
  deterministicUuid,
  generateCbcsSchedule,
} from "../src/server/solver/index.ts";
import type { CoursePlacement } from "../src/types/index.ts";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "44444444-4444-4444-8444-444444444444";
const FIXED_TIMESTAMP = "2026-12-20T07:45:00.000Z";

test("CP-55 generates valid, collision-free, repeatable CBCS schedule matching Zod schema", () => {
  const input = createSampleCbcsInput();

  const run1 = generateCbcsSchedule({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    input,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });
  const run2 = generateCbcsSchedule({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    input,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });

  // Strict repeatability
  assert.deepEqual(run1, run2);

  assert.equal(run1.schedule.status, "completed");
  assert.equal(run1.schedule.hardConstraintsPassed, true);
  assert.equal(run1.validation.isValid, true);
  assert.equal(run1.schedule.output.unplacedCourseIds.length, 0);
  assert.equal(run1.schedule.output.placements.length, input.courses.length);
  assert.equal(run1.schedule.output.totalCreditsPlanned, 15);
  assert.equal(run1.schedule.assignments.length, input.courses.length);
  assert.equal(
    run1.schedule.explanations.some((e) => e.includes("global optimality is not guaranteed")),
    true
  );

  const parsed = generatedScheduleSchema.safeParse(run1.schedule);
  assert.equal(parsed.success, true, parsed.success ? "" : JSON.stringify(parsed.error.issues));
});

test("CP-55 avoids faculty and student collisions and preserves locked placements", () => {
  const input = createSampleCbcsInput();
  const model = buildCbcsPlannerModel(input);
  const cs101 = model.courseByCode.get("CS101")!;
  const cs201 = model.courseByCode.get("CS201")!;
  const lh101 = model.rooms.find((r) => r.code === "LH-101")!;
  const thuSlot = model.timeSlots.find((s) => s.code === "THU-1")!;

  const lockedPlacement: CoursePlacement = {
    assignmentId: deterministicUuid("locked", "cs101"),
    courseId: cs101.id,
    courseCode: cs101.code,
    section: "A",
    roomId: lh101.id,
    slotId: thuSlot.id,
    enrolledCount: cs101.expectedEnrollment,
    isLocked: true,
  };

  const sharedFacultyId = deterministicUuid("faculty", "DR-ADA");
  const studentId = deterministicUuid("student", "STU-42");

  const result = generateCbcsSchedule({
    workspaceId: WORKSPACE_ID,
    versionNumber: 2,
    input,
    lockedPlacements: [lockedPlacement],
    context: {
      facultyByCourseId: {
        [cs101.id]: sharedFacultyId,
        [cs201.id]: sharedFacultyId,
      },
      studentSelections: [
        {
          studentId,
          selectedCourseCodes: ["CS101", "CS201"],
        },
      ],
    },
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });

  assert.equal(result.schedule.status, "completed");
  assert.equal(result.validation.isValid, true);

  const placedCs101 = result.schedule.output.placements.find((p) => p.courseCode === "CS101");
  const placedCs201 = result.schedule.output.placements.find((p) => p.courseCode === "CS201");
  assert.ok(placedCs101 && placedCs201);
  assert.equal(placedCs101.isLocked, true);
  assert.equal(placedCs101.roomId, lh101.id);
  assert.equal(placedCs101.slotId, thuSlot.id);
  assert.notEqual(placedCs101.slotId, placedCs201.slotId);
});

test("CP-55 reports infeasible status explicitly on impossible inputs", () => {
  const base = createSampleCbcsInput();
  const impossibleInput = {
    ...base,
    courses: [
      ...base.courses,
      {
        ...base.courses[0]!,
        id: deterministicUuid("demo-course", "IMPOSSIBLE"),
        code: "IMP999",
        expectedEnrollment: 500,
        requiredCapabilities: ["quantum-chamber"],
      },
    ],
  };

  const result = generateCbcsSchedule({
    workspaceId: WORKSPACE_ID,
    versionNumber: 3,
    input: impossibleInput,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });

  assert.equal(result.schedule.status, "infeasible");
  assert.equal(result.schedule.hardConstraintsPassed, false);
  assert.equal(result.schedule.output.unplacedCourseIds.length, 1);
  assert.equal(result.validation.isValid, false);
  assert.equal(
    result.validation.findings.some((f) => f.ruleCode === "CBCS_COURSE_UNPLACED"),
    true
  );
  assert.equal(generatedScheduleSchema.safeParse(result.schedule).success, true);
});

test("CP-55 respects maxIterations bound and returns timed_out status cleanly", () => {
  const input = createSampleCbcsInput();
  const result = generateCbcsSchedule({
    workspaceId: WORKSPACE_ID,
    versionNumber: 4,
    input,
    maxIterations: 2,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });

  assert.equal(result.schedule.status, "timed_out");
  assert.equal(result.schedule.metadata.timedOut, true);
  assert.equal(result.schedule.metadata.iterations, 2);
  assert.equal(result.schedule.hardConstraintsPassed, false);
  assert.equal(generatedScheduleSchema.safeParse(result.schedule).success, true);
});
