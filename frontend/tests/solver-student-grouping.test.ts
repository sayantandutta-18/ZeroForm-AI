import assert from "node:assert/strict";
import test from "node:test";
import { generatedScheduleSchema, validationReportSchema } from "../src/schemas/index.ts";
import {
  buildStudentArrangementModel,
  createSampleStudentArrangementInput,
  deterministicUuid,
  generateStudentGroups,
  validateStudentArrangement,
} from "../src/server/solver/index.ts";
import type { StudentTeamPod } from "../src/types/index.ts";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "44444444-4444-4444-8444-444444444444";
const FIXED_TIMESTAMP = "2026-12-20T08:15:00.000Z";

test("CP-59 generates balanced, reproducible, skill-covering teams matching Zod schemas", () => {
  const input = createSampleStudentArrangementInput();

  const run1 = generateStudentGroups({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    input,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });
  const run2 = generateStudentGroups({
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
  assert.equal(run1.schedule.output.teams.length, 2);
  assert.equal(run1.schedule.output.unassignedStudentIds.length, 0);

  // Every eligible student appears exactly once; excluded student is never placed
  const model = buildStudentArrangementModel(input);
  const allMembers = run1.schedule.output.teams.flatMap((t) => t.memberStudentIds);
  assert.equal(allMembers.length, model.eligibleStudents.length);
  assert.equal(new Set(allMembers).size, model.eligibleStudents.length);
  for (const excluded of model.excludedStudents) {
    assert.equal(allMembers.includes(excluded.id), false);
  }

  // Both teams cover all required skills
  for (const team of run1.schedule.output.teams) {
    assert.deepEqual(team.missingSkills, []);
    assert.equal(team.memberStudentIds.length, 4);
  }

  assert.equal(generatedScheduleSchema.safeParse(run1.schedule).success, true);
  assert.equal(validationReportSchema.safeParse(run1.validation.report).success, true);
});

test("CP-59 preserves locked teams and flags infeasible remainder requests", () => {
  const input = createSampleStudentArrangementInput();
  const model = buildStudentArrangementModel(input);
  const lockedMembers = model.eligibleStudents.slice(0, 3).map((s) => s.id);
  const lockedTeam: StudentTeamPod = {
    teamId: deterministicUuid("locked-team", "alpha"),
    teamLabel: "Alpha (Locked)",
    memberStudentIds: lockedMembers,
    coveredSkills: [],
    missingSkills: [],
    isLocked: true,
  };

  const result = generateStudentGroups({
    workspaceId: WORKSPACE_ID,
    versionNumber: 2,
    input,
    lockedTeams: [lockedTeam],
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });

  const preserved = result.schedule.output.teams.find((t) => t.teamId === lockedTeam.teamId);
  assert.ok(preserved);
  assert.equal(preserved.isLocked, true);
  assert.deepEqual(preserved.memberStudentIds, [...lockedMembers].sort());

  // 5 students cannot partition into [3,4] when allowRemainderTeam is false
  const infeasibleInput = {
    ...input,
    policy: {
      ...input.policy,
      minSize: 3,
      maxSize: 4,
      allowRemainderTeam: false,
    },
    students: input.students.slice(0, 5),
  };
  const infeasible = generateStudentGroups({
    workspaceId: WORKSPACE_ID,
    versionNumber: 3,
    input: infeasibleInput,
    generatedBy: USER_ID,
    generatedAt: FIXED_TIMESTAMP,
  });
  assert.equal(infeasible.schedule.status, "infeasible");
  assert.equal(infeasible.validation.isValid, false);
});

test("CP-59 validator catches duplicate, excluded, oversized, undersized, and unassigned students", () => {
  const input = createSampleStudentArrangementInput();
  const model = buildStudentArrangementModel(input);
  const s1 = model.eligibleStudents[0]!;
  const s2 = model.eligibleStudents[1]!;
  const excluded = model.excludedStudents[0]!;

  const outcome = validateStudentArrangement({
    workspaceId: WORKSPACE_ID,
    versionNumber: 4,
    input: {
      ...input,
      policy: { ...input.policy, minSize: 3, maxSize: 2, allowRemainderTeam: false },
    },
    output: {
      workflowKind: "student-arrangement",
      teams: [
        {
          teamId: deterministicUuid("t", "1"),
          teamLabel: "T1",
          memberStudentIds: [s1.id, s2.id, excluded.id], // oversized + excluded
          coveredSkills: [],
          missingSkills: [],
          isLocked: false,
        },
        {
          teamId: deterministicUuid("t", "2"),
          teamLabel: "T2",
          memberStudentIds: [s1.id], // duplicate + undersized
          coveredSkills: [],
          missingSkills: [],
          isLocked: false,
        },
      ],
      unassignedStudentIds: [],
    },
    validatedAt: FIXED_TIMESTAMP,
  });

  assert.equal(outcome.isValid, false);
  const codes = new Set(outcome.findings.map((f) => f.ruleCode));
  assert.equal(codes.has("STU_TEAM_SIZE_MIN"), true);
  assert.equal(codes.has("STU_TEAM_SIZE_MAX"), true);
  assert.equal(codes.has("STU_STUDENT_UNIQUE"), true);
  assert.equal(codes.has("STU_EXCLUDED_STUDENT"), true);
  assert.equal(codes.has("STU_REMAINDER_POLICY"), true);
  assert.equal(codes.has("STU_STUDENT_UNASSIGNED"), true);
  assert.equal(codes.has("STU_TEAM_SIZE_BALANCE"), true);
});
