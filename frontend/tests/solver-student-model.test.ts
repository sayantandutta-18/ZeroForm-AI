import assert from "node:assert/strict";
import test from "node:test";
import { studentArrangementInputSchema } from "../src/schemas/index.ts";
import {
  buildStudentArrangementModel,
  canPartitionWithoutRemainder,
  computeTargetTeamCount,
  createSampleStudentArrangementInput,
  getNormalizedStudentSkills,
  validateStudentArrangementModel,
} from "../src/server/solver/index.ts";

test("CP-58 sample student arrangement fixture passes Zod schema and never infers sensitive attributes", () => {
  const input = createSampleStudentArrangementInput();
  const parsed = studentArrangementInputSchema.safeParse(input);
  assert.equal(parsed.success, true, parsed.success ? "" : JSON.stringify(parsed.error.issues));

  const validation = validateStudentArrangementModel(input);
  assert.equal(validation.isValid, true, JSON.stringify(validation.issues));

  const model = buildStudentArrangementModel(input);
  assert.equal(model.eligibleStudents.length, 8);
  assert.equal(model.excludedStudents.length, 1);
  assert.equal(model.targetTeamCount, 2); // 8 students into teams of [3,4] => 2 teams of 4
  assert.equal(model.hasRemainder, false);
  assert.equal(model.inferredSensitiveAttributes, false);
  assert.deepEqual(getNormalizedStudentSkills(model.eligibleStudents[0]!), ["typescript", "ui"]);
});

test("CP-58 detects duplicate student IDs/numbers, invalid size bounds, and impossible remainders", () => {
  const base = createSampleStudentArrangementInput();
  const first = base.students[0]!;

  const badInput = {
    ...base,
    cohortLabel: "   ",
    policy: {
      ...base.policy,
      minSize: 5,
      maxSize: 3,
      allowRemainderTeam: false,
    },
    students: [...base.students, { ...first }],
  };

  const result = validateStudentArrangementModel(badInput);
  assert.equal(result.isValid, false);
  const codes = new Set(result.issues.map((i) => i.code));
  assert.equal(codes.has("EMPTY_COHORT_LABEL"), true);
  assert.equal(codes.has("INVALID_TEAM_SIZE_BOUNDS"), true);
  assert.equal(codes.has("DUPLICATE_STUDENT_ID"), true);
  assert.equal(codes.has("DUPLICATE_STUDENT_NUMBER"), true);

  // 5 students cannot partition into [3,4] without remainder
  assert.equal(canPartitionWithoutRemainder(5, 3, 4), false);
  assert.equal(canPartitionWithoutRemainder(7, 3, 4), true); // 4 + 3
  assert.equal(
    computeTargetTeamCount(5, {
      minSize: 3,
      maxSize: 4,
      allowRemainderTeam: true,
      requiredSkillsPerTeam: [],
      enableSensitiveBalanceRules: false,
    }),
    2
  );

  const remResult = validateStudentArrangementModel({
    ...base,
    policy: { ...base.policy, minSize: 3, maxSize: 4, allowRemainderTeam: false },
    students: base.students.slice(0, 5),
  });
  assert.equal(
    remResult.issues.some((i) => i.code === "REMAINDER_IMPOSSIBLE"),
    true
  );
});
