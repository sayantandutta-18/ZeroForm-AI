/**
 * Student Arrangement normalized domain model, roster uniqueness checks,
 * team size feasibility calculations, and synthetic test fixtures (CP-58).
 *
 * Explicitly avoids inferring any sensitive or demographic attributes from names,
 * IDs, cohorts, or departments. All grouping criteria must be user-provided.
 * Pure module: reuses canonical types from `@/types`.
 */

import type {
  StudentArrangementInputPayload,
  StudentRosterEntry,
  TeamSizePolicy,
  Uuid,
} from "@/types";
import { deterministicUuid } from "./constraints.ts";
import { normalizeResourceKey } from "./time-resources.ts";

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export type StudentModelIssueCode =
  | "EMPTY_COHORT_LABEL"
  | "EMPTY_STUDENTS"
  | "DUPLICATE_STUDENT_ID"
  | "DUPLICATE_STUDENT_NUMBER"
  | "INVALID_TEAM_SIZE_BOUNDS"
  | "NO_ELIGIBLE_STUDENTS"
  | "INSUFFICIENT_STUDENTS_FOR_TEAM"
  | "REMAINDER_IMPOSSIBLE";

export interface StudentModelIssue {
  readonly code: StudentModelIssueCode;
  readonly message: string;
  readonly entityRefs: readonly Uuid[];
}

export interface StudentArrangementModel {
  readonly cohortLabel: string;
  readonly policy: TeamSizePolicy;
  readonly students: readonly StudentRosterEntry[];
  readonly eligibleStudents: readonly StudentRosterEntry[];
  readonly excludedStudents: readonly StudentRosterEntry[];
  readonly studentById: ReadonlyMap<Uuid, StudentRosterEntry>;
  readonly requiredSkillsNormalized: readonly string[];
  readonly targetTeamCount: number;
  readonly hasRemainder: boolean;
  readonly inferredSensitiveAttributes: false;
}

export interface StudentModelValidationResult {
  readonly isValid: boolean;
  readonly issues: readonly StudentModelIssue[];
}

/* -------------------------------------------------------------------------- */
/* Skill & Team Count Helpers                                                 */
/* -------------------------------------------------------------------------- */

export function getNormalizedStudentSkills(student: StudentRosterEntry): readonly string[] {
  const unique = new Set<string>();
  for (const skill of student.verifiedSkills) {
    const key = normalizeResourceKey(skill);
    if (key) {
      unique.add(key);
    }
  }
  return [...unique].sort((a, b) => a.localeCompare(b));
}

/**
 * Computes whether `studentCount` can be partitioned into teams of size `[minSize, maxSize]`
 * without needing a remainder team.
 */
export function canPartitionWithoutRemainder(
  studentCount: number,
  minSize: number,
  maxSize: number
): boolean {
  if (studentCount === 0) {
    return true;
  }
  if (minSize <= 0 || maxSize < minSize || studentCount < minSize) {
    return false;
  }
  const minTeams = Math.ceil(studentCount / maxSize);
  const maxTeams = Math.floor(studentCount / minSize);
  return minTeams <= maxTeams;
}

/**
 * Computes a deterministic target team count given policy bounds and eligible student count.
 */
export function computeTargetTeamCount(studentCount: number, policy: TeamSizePolicy): number {
  if (studentCount <= 0 || policy.maxSize <= 0) {
    return 0;
  }
  if (canPartitionWithoutRemainder(studentCount, policy.minSize, policy.maxSize)) {
    return Math.ceil(studentCount / policy.maxSize);
  }
  return policy.allowRemainderTeam
    ? Math.ceil(studentCount / policy.maxSize)
    : Math.floor(studentCount / policy.minSize);
}

/* -------------------------------------------------------------------------- */
/* Model Builder & Validation                                                 */
/* -------------------------------------------------------------------------- */

export function buildStudentArrangementModel(
  input: StudentArrangementInputPayload
): StudentArrangementModel {
  const students = [...input.students].sort(
    (a, b) => a.studentNumber.localeCompare(b.studentNumber) || a.id.localeCompare(b.id)
  );
  const eligibleStudents = students.filter((s) => !s.isExcluded);
  const excludedStudents = students.filter((s) => s.isExcluded === true);

  const studentById = new Map<Uuid, StudentRosterEntry>();
  for (const student of students) {
    studentById.set(student.id, student);
  }

  const requiredSkillsNormalized = [
    ...new Set(input.policy.requiredSkillsPerTeam.map(normalizeResourceKey).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b));

  const targetTeamCount = computeTargetTeamCount(eligibleStudents.length, input.policy);
  const hasRemainder = !canPartitionWithoutRemainder(
    eligibleStudents.length,
    input.policy.minSize,
    input.policy.maxSize
  );

  return {
    cohortLabel: input.cohortLabel.trim(),
    policy: input.policy,
    students,
    eligibleStudents,
    excludedStudents,
    studentById,
    requiredSkillsNormalized,
    targetTeamCount,
    hasRemainder,
    inferredSensitiveAttributes: false,
  };
}

/**
 * Validates student roster uniqueness, team size bounds, eligibility, and
 * remainder partition feasibility.
 */
export function validateStudentArrangementModel(
  input: StudentArrangementInputPayload
): StudentModelValidationResult {
  const issues: StudentModelIssue[] = [];

  if (!input.cohortLabel.trim()) {
    issues.push({
      code: "EMPTY_COHORT_LABEL",
      message: "Cohort label is required.",
      entityRefs: [],
    });
  }

  if (
    input.policy.minSize < 1 ||
    input.policy.maxSize < 1 ||
    input.policy.minSize > input.policy.maxSize
  ) {
    issues.push({
      code: "INVALID_TEAM_SIZE_BOUNDS",
      message: `Team size bounds [${input.policy.minSize}, ${input.policy.maxSize}] are invalid.`,
      entityRefs: [],
    });
  }

  if (input.students.length === 0) {
    issues.push({
      code: "EMPTY_STUDENTS",
      message: "At least one student roster entry is required.",
      entityRefs: [],
    });
  }

  const seenIds = new Set<Uuid>();
  const seenNumbers = new Set<string>();
  for (const student of input.students) {
    if (seenIds.has(student.id)) {
      issues.push({
        code: "DUPLICATE_STUDENT_ID",
        message: `Duplicate student ID "${student.id}" (${student.studentNumber}).`,
        entityRefs: [student.id],
      });
    }
    seenIds.add(student.id);

    const numKey = student.studentNumber.trim().toLowerCase();
    if (seenNumbers.has(numKey)) {
      issues.push({
        code: "DUPLICATE_STUDENT_NUMBER",
        message: `Duplicate student number "${student.studentNumber}".`,
        entityRefs: [student.id],
      });
    }
    seenNumbers.add(numKey);
  }

  const model = buildStudentArrangementModel(input);
  if (input.students.length > 0 && model.eligibleStudents.length === 0) {
    issues.push({
      code: "NO_ELIGIBLE_STUDENTS",
      message: "All students in the roster are marked excluded.",
      entityRefs: [],
    });
  }

  if (
    model.eligibleStudents.length > 0 &&
    input.policy.minSize >= 1 &&
    input.policy.maxSize >= input.policy.minSize
  ) {
    if (model.eligibleStudents.length < input.policy.minSize && !input.policy.allowRemainderTeam) {
      issues.push({
        code: "INSUFFICIENT_STUDENTS_FOR_TEAM",
        message: `${model.eligibleStudents.length} eligible student(s) cannot form a team of minimum size ${input.policy.minSize} with remainder teams disallowed.`,
        entityRefs: [],
      });
    } else if (model.hasRemainder && !input.policy.allowRemainderTeam) {
      issues.push({
        code: "REMAINDER_IMPOSSIBLE",
        message: `${model.eligibleStudents.length} eligible student(s) cannot be partitioned into teams of [${input.policy.minSize}, ${input.policy.maxSize}] without a remainder team.`,
        entityRefs: [],
      });
    }
  }

  issues.sort((a, b) => a.code.localeCompare(b.code) || a.message.localeCompare(b.message));

  return {
    isValid: issues.length === 0,
    issues,
  };
}

/* -------------------------------------------------------------------------- */
/* Synthetic Demo Fixture Builder                                             */
/* -------------------------------------------------------------------------- */

export function createSampleStudentArrangementInput(): StudentArrangementInputPayload {
  const entries: readonly Omit<StudentRosterEntry, "id">[] = [
    {
      studentNumber: "ST-101",
      displayName: "Aarav Sen",
      cohort: "2026-A",
      departmentCode: "CS",
      verifiedSkills: ["typescript", "ui"],
    },
    {
      studentNumber: "ST-102",
      displayName: "Diya Bose",
      cohort: "2026-B",
      departmentCode: "DS",
      verifiedSkills: ["data", "python"],
    },
    {
      studentNumber: "ST-103",
      displayName: "Kabir Das",
      cohort: "2026-A",
      departmentCode: "CS",
      verifiedSkills: ["backend", "sql"],
    },
    {
      studentNumber: "ST-104",
      displayName: "Meera Nair",
      cohort: "2026-B",
      departmentCode: "IT",
      verifiedSkills: ["typescript", "qa"],
    },
    {
      studentNumber: "ST-105",
      displayName: "Rohan Roy",
      cohort: "2026-C",
      departmentCode: "DS",
      verifiedSkills: ["data", "backend"],
    },
    {
      studentNumber: "ST-106",
      displayName: "Ananya Pal",
      cohort: "2026-C",
      departmentCode: "IT",
      verifiedSkills: ["ui", "qa"],
    },
    {
      studentNumber: "ST-107",
      displayName: "Nikhil Rao",
      cohort: "2026-A",
      departmentCode: "CS",
      verifiedSkills: ["backend"],
    },
    {
      studentNumber: "ST-108",
      displayName: "Priya Dey",
      cohort: "2026-B",
      departmentCode: "DS",
      verifiedSkills: ["typescript", "data"],
    },
    {
      studentNumber: "ST-109",
      displayName: "Samar Mitra",
      cohort: "2026-C",
      departmentCode: "CS",
      verifiedSkills: [],
      isExcluded: true,
      exclusionReason: "On approved medical leave",
    },
  ];

  return {
    workflowKind: "student-arrangement",
    cohortLabel: "Fall 2026 Capstone Cohort",
    policy: {
      minSize: 3,
      maxSize: 4,
      allowRemainderTeam: true,
      requiredSkillsPerTeam: ["typescript", "backend"],
      enableSensitiveBalanceRules: false,
    },
    students: entries.map((entry) => ({
      id: deterministicUuid("demo-student", entry.studentNumber),
      ...entry,
    })),
  };
}
