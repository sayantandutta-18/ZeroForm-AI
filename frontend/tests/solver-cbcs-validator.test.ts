import assert from "node:assert/strict";
import test from "node:test";
import { validationReportSchema } from "../src/schemas/index.ts";
import {
  buildCbcsPlannerModel,
  createSampleCbcsInput,
  deterministicUuid,
  validateCbcsSchedule,
} from "../src/server/solver/index.ts";
import type { CoursePlacement, CoursePlannerOutputPayload } from "../src/types/index.ts";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const FIXED_TIMESTAMP = "2026-12-20T07:30:00.000Z";

function makeValidPlacementOutput(): {
  input: ReturnType<typeof createSampleCbcsInput>;
  output: CoursePlannerOutputPayload;
} {
  const input = createSampleCbcsInput();
  const model = buildCbcsPlannerModel(input);
  const cs101 = model.courseByCode.get("CS101")!;
  const cs201 = model.courseByCode.get("CS201")!;
  const cs202l = model.courseByCode.get("CS202L")!;
  const ma102 = model.courseByCode.get("MA102")!;
  const hs104 = model.courseByCode.get("HS104")!;

  const lh101 = model.rooms.find((r) => r.code === "LH-101")!;
  const lh102 = model.rooms.find((r) => r.code === "LH-102")!;
  const lab201 = model.rooms.find((r) => r.code === "LAB-201")!;

  const [sMon1, sMon2, sTue1, sWed1, sThu1] = model.timeSlots;

  const placements: CoursePlacement[] = [
    {
      assignmentId: deterministicUuid("p", "1"),
      courseId: cs101.id,
      courseCode: cs101.code,
      section: "A",
      roomId: lh101.id,
      slotId: sMon1!.id,
      enrolledCount: cs101.expectedEnrollment,
      isLocked: false,
    },
    {
      assignmentId: deterministicUuid("p", "2"),
      courseId: cs201.id,
      courseCode: cs201.code,
      section: "A",
      roomId: lh102.id,
      slotId: sMon2!.id,
      enrolledCount: cs201.expectedEnrollment,
      isLocked: false,
    },
    {
      assignmentId: deterministicUuid("p", "3"),
      courseId: cs202l.id,
      courseCode: cs202l.code,
      section: "A",
      roomId: lab201.id,
      slotId: sTue1!.id,
      enrolledCount: cs202l.expectedEnrollment,
      isLocked: false,
    },
    {
      assignmentId: deterministicUuid("p", "4"),
      courseId: ma102.id,
      courseCode: ma102.code,
      section: "A",
      roomId: lh101.id,
      slotId: sWed1!.id,
      enrolledCount: ma102.expectedEnrollment,
      isLocked: false,
    },
    {
      assignmentId: deterministicUuid("p", "5"),
      courseId: hs104.id,
      courseCode: hs104.code,
      section: "A",
      roomId: lh102.id,
      slotId: sThu1!.id,
      enrolledCount: hs104.expectedEnrollment,
      isLocked: false,
    },
  ];

  return {
    input,
    output: {
      workflowKind: "course-planner",
      totalCreditsPlanned: 15,
      placements,
      unplacedCourseIds: [],
    },
  };
}

test("CP-54 valid CBCS schedule passes all hard and soft rules cleanly", () => {
  const { input, output } = makeValidPlacementOutput();
  const outcome = validateCbcsSchedule({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    input,
    output,
    validatedAt: FIXED_TIMESTAMP,
  });

  assert.equal(outcome.isValid, true, JSON.stringify(outcome.findings, null, 2));
  assert.equal(outcome.hardViolationCount, 0);
  assert.equal(outcome.softWarningCount, 0);
  assert.equal(validationReportSchema.safeParse(outcome.report).success, true);
});

test("CP-54 detects room capacity, capability, and room/time overlap collisions", () => {
  const { input, output } = makeValidPlacementOutput();
  const model = buildCbcsPlannerModel(input);
  const lab = model.rooms.find((r) => r.code === "LAB-201")!;
  const lh102 = model.rooms.find((r) => r.code === "LH-102")!;
  const [sMon1] = model.timeSlots;

  // Force CS202L into LH-102 (missing lab/computers), MA102 into LAB-201 (capacity exceeded),
  // and CS201 into same room & slot as CS101 (double-booking).
  const badPlacements = output.placements.map((p) => {
    if (p.courseCode === "CS202L") {
      return { ...p, roomId: lh102.id };
    }
    if (p.courseCode === "MA102") {
      return { ...p, roomId: lab.id };
    }
    if (p.courseCode === "CS201") {
      return { ...p, roomId: output.placements[0]!.roomId, slotId: sMon1!.id };
    }
    return p;
  });

  const outcome = validateCbcsSchedule({
    workspaceId: WORKSPACE_ID,
    versionNumber: 2,
    input,
    output: { ...output, placements: badPlacements },
    validatedAt: FIXED_TIMESTAMP,
  });

  assert.equal(outcome.isValid, false);
  const codes = new Set(outcome.findings.map((f) => f.ruleCode));
  assert.equal(codes.has("SYS_ROOM_CAPACITY"), true);
  assert.equal(codes.has("SYS_ROOM_CAPABILITY"), true);
  assert.equal(codes.has("SYS_ROOM_TIME_OVERLAP"), true);
  assert.equal(validationReportSchema.safeParse(outcome.report).success, true);
});

test("CP-54 detects faculty and student collisions in overlapping slots", () => {
  const { input, output } = makeValidPlacementOutput();
  const model = buildCbcsPlannerModel(input);
  const [sMon1] = model.timeSlots;
  const cs101 = model.courseByCode.get("CS101")!;
  const cs201 = model.courseByCode.get("CS201")!;

  // Place CS201 in different room but same slot as CS101
  const overlapping = output.placements.map((p) =>
    p.courseCode === "CS201" ? { ...p, slotId: sMon1!.id } : p
  );

  const facultyId = deterministicUuid("faculty", "DR-SMITH");
  const studentId = deterministicUuid("student", "STU-001");

  const outcome = validateCbcsSchedule({
    workspaceId: WORKSPACE_ID,
    versionNumber: 3,
    input,
    output: { ...output, placements: overlapping },
    context: {
      facultyByCourseId: {
        [cs101.id]: facultyId,
        [cs201.id]: facultyId,
      },
      studentSelections: [
        {
          studentId,
          selectedCourseCodes: ["CS101", "CS201"],
        },
      ],
    },
    validatedAt: FIXED_TIMESTAMP,
  });

  assert.equal(outcome.isValid, false);
  const overlapFindings = outcome.findings.filter((f) => f.ruleCode === "CBCS_COURSE_OVERLAP");
  assert.equal(overlapFindings.length, 2);
  assert.equal(
    overlapFindings.some((f) => f.entityRefs.includes(facultyId)),
    true
  );
  assert.equal(
    overlapFindings.some((f) => f.entityRefs.includes(studentId)),
    true
  );
});

test("CP-54 detects credit min/max, duplicate course, unplaced course, decimal credits, and day clustering", () => {
  const { input, output } = makeValidPlacementOutput();
  const model = buildCbcsPlannerModel(input);
  const [sMon1] = model.timeSlots;

  // Duplicate CS101, drop HS104, cluster all remaining on MON-1
  const first = output.placements[0]!;
  const badPlacements = [
    ...output.placements.slice(0, 4).map((p) => ({ ...p, slotId: sMon1!.id })),
    { ...first, assignmentId: deterministicUuid("p", "dup-cs101") },
  ];

  const badInput = {
    ...input,
    creditPolicy: {
      minCredits: 18,
      maxCredits: 16,
      allowDecimalCredits: false,
    },
    courses: input.courses.map((c) => (c.code === "CS101" ? { ...c, credits: 3.5 } : c)),
  };

  const outcome = validateCbcsSchedule({
    workspaceId: WORKSPACE_ID,
    versionNumber: 4,
    input: badInput,
    output: { ...output, placements: badPlacements },
    validatedAt: FIXED_TIMESTAMP,
  });

  assert.equal(outcome.isValid, false);
  const codes = new Set(outcome.findings.map((f) => f.ruleCode));
  assert.equal(codes.has("CBCS_DUPLICATE_COURSE"), true);
  assert.equal(codes.has("CBCS_COURSE_UNPLACED"), true);
  assert.equal(codes.has("CBCS_CREDIT_MIN"), true);
  assert.equal(codes.has("CBCS_DECIMAL_CREDIT_POLICY"), true);
  assert.equal(codes.has("CBCS_BALANCED_DAY_SPREAD"), true);

  // Also test CBCS_CREDIT_MAX independently
  const maxOutcome = validateCbcsSchedule({
    workspaceId: WORKSPACE_ID,
    versionNumber: 5,
    input: {
      ...input,
      creditPolicy: { minCredits: 1, maxCredits: 10, allowDecimalCredits: false },
    },
    output,
    validatedAt: FIXED_TIMESTAMP,
  });
  assert.equal(
    maxOutcome.findings.some((f) => f.ruleCode === "CBCS_CREDIT_MAX"),
    true
  );

  // Ensure deterministic ordering across repeated runs
  const repeat = validateCbcsSchedule({
    workspaceId: WORKSPACE_ID,
    versionNumber: 5,
    input: {
      ...input,
      creditPolicy: { minCredits: 1, maxCredits: 10, allowDecimalCredits: false },
    },
    output,
    validatedAt: FIXED_TIMESTAMP,
  });
  assert.deepEqual(maxOutcome, repeat);
  assert.ok(model.courses.length === 5);
});
