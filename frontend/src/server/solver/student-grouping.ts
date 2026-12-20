/**
 * Deterministic Student Arrangement validator and bounded heuristic grouping engine (CP-59).
 *
 * Groups eligible students into teams respecting configured min/max sizes, remainder
 * policy, locked team assignments, excluded student flags, and user-provided
 * skill/cohort criteria. Never silently drops or duplicates any student.
 *
 * Pure module: reuses CP-51 (`evaluateRules`) and CP-58 (`student-model`).
 */

import type {
  AllocationAssignment,
  ConstraintRule,
  GeneratedSchedule,
  IsoTimestamp,
  SolverRunStatus,
  StudentArrangementInputPayload,
  StudentArrangementOutputPayload,
  StudentRosterEntry,
  StudentTeamPod,
  Uuid,
} from "@/types";
import {
  SOLVER_VERSION,
  computeConstraintSetHash,
  deterministicUuid,
  evaluateRules,
  formatRuleExplanation,
  type RuleEngineOutcome,
  type RuleEvaluator,
  type RuleFindingDraft,
} from "./constraints.ts";
import {
  buildStudentArrangementModel,
  getNormalizedStudentSkills,
  validateStudentArrangementModel,
  type StudentArrangementModel,
} from "./student-model.ts";
import { normalizeResourceKey } from "./time-resources.ts";

export const STUDENT_GROUPING_ALGORITHM = "student-grouping-balanced-skills-v1" as const;

export interface ValidateStudentArrangementInput {
  readonly workspaceId: Uuid;
  readonly versionNumber: number;
  readonly input: StudentArrangementInputPayload;
  readonly output: StudentArrangementOutputPayload;
  readonly constraints?: readonly ConstraintRule[];
  readonly validatedAt: IsoTimestamp;
}

export interface GenerateStudentGroupsOptions {
  readonly workspaceId: Uuid;
  readonly versionNumber: number;
  readonly input: StudentArrangementInputPayload;
  readonly constraints?: readonly ConstraintRule[];
  readonly lockedTeams?: readonly StudentTeamPod[];
  readonly maxIterations?: number;
  readonly generatedBy: Uuid;
  readonly generatedAt: IsoTimestamp;
}

export interface GenerateStudentGroupsResult {
  readonly schedule: GeneratedSchedule<"student-arrangement">;
  readonly validation: RuleEngineOutcome;
}

interface StudentValidationData {
  readonly model: StudentArrangementModel;
  readonly input: StudentArrangementInputPayload;
  readonly output: StudentArrangementOutputPayload;
}

function computeTeamSkillCoverage(
  memberIds: readonly Uuid[],
  studentById: ReadonlyMap<Uuid, StudentRosterEntry>,
  requiredSkillsNormalized: readonly string[]
): { readonly coveredSkills: readonly string[]; readonly missingSkills: readonly string[] } {
  const covered = new Set<string>();
  for (const studentId of memberIds) {
    const student = studentById.get(studentId);
    if (!student) {
      continue;
    }
    for (const skill of getNormalizedStudentSkills(student)) {
      covered.add(skill);
    }
  }
  const missing = requiredSkillsNormalized.filter((req) => !covered.has(req));
  return {
    coveredSkills: [...covered].sort((a, b) => a.localeCompare(b)),
    missingSkills: [...missing].sort((a, b) => a.localeCompare(b)),
  };
}

/* -------------------------------------------------------------------------- */
/* Validator                                                                  */
/* -------------------------------------------------------------------------- */

function buildStudentEvaluators(): Readonly<Record<string, RuleEvaluator<StudentValidationData>>> {
  return {
    SYS_INPUT_COMPLETENESS: (data, _rule, def) => {
      const result = validateStudentArrangementModel(data.input);
      return result.issues.map((issue): RuleFindingDraft => ({
        ruleCode: def.code,
        entityRefs: issue.entityRefs,
        message: `Input completeness issue (${issue.code}).`,
        explanation: formatRuleExplanation(def.explanationTemplate, {
          missingField: issue.message,
        }),
      }));
    },

    STU_TEAM_SIZE_MIN: (data, _rule, def) => {
      const findings: RuleFindingDraft[] = [];
      for (const team of data.output.teams) {
        const size = team.memberStudentIds.length;
        if (size < data.model.policy.minSize && !data.model.policy.allowRemainderTeam) {
          findings.push({
            ruleCode: def.code,
            entityRefs: [team.teamId, ...team.memberStudentIds],
            message: `Team ${team.teamLabel} has ${size} member(s), below minSize=${data.model.policy.minSize}.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              teamLabel: team.teamLabel,
              size,
              minSize: data.model.policy.minSize,
            }),
          });
        }
      }
      return findings;
    },

    STU_TEAM_SIZE_MAX: (data, _rule, def) => {
      const findings: RuleFindingDraft[] = [];
      for (const team of data.output.teams) {
        const size = team.memberStudentIds.length;
        if (size > data.model.policy.maxSize) {
          findings.push({
            ruleCode: def.code,
            entityRefs: [team.teamId, ...team.memberStudentIds],
            message: `Team ${team.teamLabel} has ${size} member(s), exceeding maxSize=${data.model.policy.maxSize}.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              teamLabel: team.teamLabel,
              size,
              maxSize: data.model.policy.maxSize,
            }),
          });
        }
      }
      return findings;
    },

    STU_STUDENT_UNIQUE: (data, _rule, def) => {
      const teamIdsByStudent = new Map<Uuid, Uuid[]>();
      for (const team of data.output.teams) {
        for (const studentId of team.memberStudentIds) {
          const list = teamIdsByStudent.get(studentId) ?? [];
          list.push(team.teamId);
          teamIdsByStudent.set(studentId, list);
        }
      }

      const findings: RuleFindingDraft[] = [];
      for (const [studentId, teamIds] of teamIdsByStudent.entries()) {
        if (teamIds.length > 1) {
          const student = data.model.studentById.get(studentId);
          findings.push({
            ruleCode: def.code,
            entityRefs: [studentId, ...teamIds],
            message: `Student ${student?.studentNumber ?? studentId} appears in ${teamIds.length} teams.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              studentNumber: student?.studentNumber ?? studentId,
            }),
          });
        }
      }
      return findings;
    },

    STU_EXCLUDED_STUDENT: (data, _rule, def) => {
      const findings: RuleFindingDraft[] = [];
      for (const team of data.output.teams) {
        for (const studentId of team.memberStudentIds) {
          const student = data.model.studentById.get(studentId);
          if (student?.isExcluded) {
            findings.push({
              ruleCode: def.code,
              entityRefs: [student.id, team.teamId],
              message: `Excluded student ${student.studentNumber} is assigned to team ${team.teamLabel}.`,
              explanation: formatRuleExplanation(def.explanationTemplate, {
                studentNumber: student.studentNumber,
                teamLabel: team.teamLabel,
              }),
            });
          }
        }
      }
      return findings;
    },

    STU_REMAINDER_POLICY: (data, _rule, def) => {
      if (data.model.policy.allowRemainderTeam) {
        return [];
      }
      const findings: RuleFindingDraft[] = [];
      for (const team of data.output.teams) {
        const size = team.memberStudentIds.length;
        if (size > 0 && size < data.model.policy.minSize) {
          findings.push({
            ruleCode: def.code,
            entityRefs: [team.teamId],
            message: `Remainder team ${team.teamLabel} of size ${size} is disallowed by policy.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              teamLabel: team.teamLabel,
              size,
            }),
          });
        }
      }
      return findings;
    },

    STU_STUDENT_UNASSIGNED: (data, _rule, def) => {
      const assignedIds = new Set<Uuid>();
      for (const team of data.output.teams) {
        for (const sid of team.memberStudentIds) {
          assignedIds.add(sid);
        }
      }
      const reported = new Set<Uuid>();
      const findings: RuleFindingDraft[] = [];

      for (const student of data.model.eligibleStudents) {
        if (!assignedIds.has(student.id)) {
          reported.add(student.id);
          findings.push({
            ruleCode: def.code,
            entityRefs: [student.id],
            message: `Student ${student.studentNumber} is unassigned.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              studentNumber: student.studentNumber,
            }),
          });
        }
      }

      for (const unassignedId of data.output.unassignedStudentIds) {
        if (reported.has(unassignedId)) {
          continue;
        }
        const student = data.model.studentById.get(unassignedId);
        findings.push({
          ruleCode: def.code,
          entityRefs: [unassignedId],
          message: `Student ${student?.studentNumber ?? unassignedId} is marked unassigned.`,
          explanation: formatRuleExplanation(def.explanationTemplate, {
            studentNumber: student?.studentNumber ?? unassignedId,
          }),
        });
      }

      return findings;
    },

    STU_REQUIRED_SKILL_COVERAGE: (data, _rule, def) => {
      if (data.model.requiredSkillsNormalized.length === 0) {
        return [];
      }
      const findings: RuleFindingDraft[] = [];
      for (const team of data.output.teams) {
        const { missingSkills } = computeTeamSkillCoverage(
          team.memberStudentIds,
          data.model.studentById,
          data.model.requiredSkillsNormalized
        );
        for (const missingSkill of missingSkills) {
          findings.push({
            ruleCode: def.code,
            entityRefs: [team.teamId],
            message: `Team ${team.teamLabel} is missing required skill "${missingSkill}".`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              teamLabel: team.teamLabel,
              missingSkill,
            }),
          });
        }
      }
      return findings;
    },

    STU_COHORT_DIVERSITY: (data, _rule, def) => {
      const cohortsInRoster = new Set(data.model.eligibleStudents.map((s) => s.cohort));
      if (cohortsInRoster.size < 2) {
        return [];
      }
      const findings: RuleFindingDraft[] = [];
      for (const team of data.output.teams) {
        if (team.memberStudentIds.length < 2) {
          continue;
        }
        const teamCohorts = new Set<string>();
        for (const sid of team.memberStudentIds) {
          const student = data.model.studentById.get(sid);
          if (student) {
            teamCohorts.add(student.cohort);
          }
        }
        if (teamCohorts.size === 1) {
          const onlyCohort = [...teamCohorts][0] ?? "";
          findings.push({
            ruleCode: def.code,
            entityRefs: [team.teamId],
            message: `Team ${team.teamLabel} has members solely from cohort ${onlyCohort}.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              teamLabel: team.teamLabel,
              cohort: onlyCohort,
            }),
          });
        }
      }
      return findings;
    },

    STU_TEAM_SIZE_BALANCE: (data, _rule, def) => {
      if (data.output.teams.length < 2) {
        return [];
      }
      const sizes = data.output.teams.map((t) => t.memberStudentIds.length);
      const minTeamSize = Math.min(...sizes);
      const maxTeamSize = Math.max(...sizes);
      const spread = maxTeamSize - minTeamSize;
      if (spread > 1) {
        return [
          {
            ruleCode: def.code,
            entityRefs: data.output.teams.map((t) => t.teamId),
            message: `Team sizes range from ${minTeamSize} to ${maxTeamSize} (spread ${spread}).`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              minTeamSize,
              maxTeamSize,
              spread,
            }),
          },
        ];
      }
      return [];
    },
  };
}

export function validateStudentArrangement(
  params: ValidateStudentArrangementInput
): RuleEngineOutcome {
  const model = buildStudentArrangementModel(params.input);

  return evaluateRules<StudentValidationData>(
    {
      workspaceId: params.workspaceId,
      versionNumber: params.versionNumber,
      workflowKind: "student-arrangement",
      rules: params.constraints ?? [],
      data: {
        model,
        input: params.input,
        output: params.output,
      },
      validatedAt: params.validatedAt,
    },
    buildStudentEvaluators()
  );
}

/* -------------------------------------------------------------------------- */
/* Generator                                                                  */
/* -------------------------------------------------------------------------- */

function orderStudentsForGrouping(
  students: readonly StudentRosterEntry[],
  requiredSkillsNormalized: readonly string[]
): readonly StudentRosterEntry[] {
  const reqSet = new Set(requiredSkillsNormalized);

  return [...students].sort((a, b) => {
    const aSkills = getNormalizedStudentSkills(a).filter((s) => reqSet.has(s)).length;
    const bSkills = getNormalizedStudentSkills(b).filter((s) => reqSet.has(s)).length;
    // Place students carrying required skills first so teams cover skills evenly.
    if (aSkills !== bSkills) {
      return bSkills - aSkills;
    }
    const cohortDiff = a.cohort.localeCompare(b.cohort);
    if (cohortDiff !== 0) {
      return cohortDiff;
    }
    return a.studentNumber.localeCompare(b.studentNumber) || a.id.localeCompare(b.id);
  });
}

function toStudentAllocationAssignments(
  workspaceId: Uuid,
  versionNumber: number,
  teams: readonly StudentTeamPod[]
): readonly AllocationAssignment[] {
  const assignments: AllocationAssignment[] = [];
  for (const team of teams) {
    team.memberStudentIds.forEach((studentId, index) => {
      assignments.push({
        id: deterministicUuid(
          "student-assignment",
          `${workspaceId}:${versionNumber}:${team.teamId}:${studentId}`
        ),
        workspaceId,
        versionNumber,
        entityType: "student",
        entityId: studentId,
        resourceId: team.teamId,
        slotId: null,
        position: { orderIndex: index },
        isLocked: team.isLocked,
        metadata: {
          teamLabel: team.teamLabel,
        },
      });
    });
  }
  return assignments;
}

export function generateStudentGroups(
  options: GenerateStudentGroupsOptions
): GenerateStudentGroupsResult {
  const maxIterations = Math.max(1, options.maxIterations ?? 10000);
  const constraints = options.constraints ?? [];
  const model = buildStudentArrangementModel(options.input);

  interface MutableTeam {
    teamId: Uuid;
    teamLabel: string;
    members: Uuid[];
    isLocked: boolean;
  }

  const mutableTeams: MutableTeam[] = [];
  const assignedStudentIds = new Set<Uuid>();

  // 1. Seed locked teams first (never modified).
  const sortedLocked = [...(options.lockedTeams ?? [])].sort(
    (a, b) => a.teamLabel.localeCompare(b.teamLabel) || a.teamId.localeCompare(b.teamId)
  );
  for (const locked of sortedLocked) {
    mutableTeams.push({
      teamId: locked.teamId,
      teamLabel: locked.teamLabel,
      members: [...locked.memberStudentIds],
      isLocked: true,
    });
    for (const sid of locked.memberStudentIds) {
      assignedStudentIds.add(sid);
    }
  }

  const remainingStudents = orderStudentsForGrouping(
    model.eligibleStudents.filter((s) => !assignedStudentIds.has(s.id)),
    model.requiredSkillsNormalized
  );

  // Create needed unlocked teams deterministically.
  const totalNeeded = Math.max(mutableTeams.length, model.targetTeamCount);
  for (let i = mutableTeams.length; i < totalNeeded; i += 1) {
    const label = `Team ${i + 1}`;
    mutableTeams.push({
      teamId: deterministicUuid(
        "student-team",
        `${options.workspaceId}:${options.versionNumber}:${i + 1}`
      ),
      teamLabel: label,
      members: [],
      isLocked: false,
    });
  }

  const unassignedStudentIds: Uuid[] = [];
  let iterations = 0;
  let timedOut = false;

  // 2. Assign each remaining student to the best open unlocked team.
  for (const student of remainingStudents) {
    if (timedOut) {
      unassignedStudentIds.push(student.id);
      continue;
    }

    const studentSkills = getNormalizedStudentSkills(student);
    let bestTeam: { team: MutableTeam; score: number } | undefined;

    for (const team of mutableTeams) {
      iterations += 1;
      if (iterations > maxIterations) {
        timedOut = true;
        break;
      }
      if (team.isLocked || team.members.length >= model.policy.maxSize) {
        continue;
      }

      const { coveredSkills, missingSkills } = computeTeamSkillCoverage(
        team.members,
        model.studentById,
        model.requiredSkillsNormalized
      );
      const coveredSet = new Set(coveredSkills);
      const newlyCoveredRequired = studentSkills.filter(
        (skill) => missingSkills.includes(skill) && !coveredSet.has(normalizeResourceKey(skill))
      ).length;

      const cohortCount = team.members.reduce((count, sid) => {
        const m = model.studentById.get(sid);
        return m && m.cohort === student.cohort ? count + 1 : count;
      }, 0);

      // Lower score is better: balance team size first, reward covering missing skills,
      // and encourage cross-cohort diversity.
      const score = team.members.length * 100 - newlyCoveredRequired * 40 + cohortCount * 15;

      if (!bestTeam || score < bestTeam.score) {
        bestTeam = { team, score };
      }
    }

    if (bestTeam) {
      bestTeam.team.members.push(student.id);
      assignedStudentIds.add(student.id);
    } else {
      unassignedStudentIds.push(student.id);
    }
  }

  const teams: StudentTeamPod[] = mutableTeams
    .filter((t) => t.members.length > 0 || t.isLocked)
    .map((team) => {
      const sortedMembers = [...team.members].sort();
      const { coveredSkills, missingSkills } = computeTeamSkillCoverage(
        sortedMembers,
        model.studentById,
        model.requiredSkillsNormalized
      );
      return {
        teamId: team.teamId,
        teamLabel: team.teamLabel,
        memberStudentIds: sortedMembers,
        coveredSkills,
        missingSkills,
        isLocked: team.isLocked,
      };
    });

  teams.sort((a, b) => a.teamLabel.localeCompare(b.teamLabel) || a.teamId.localeCompare(b.teamId));
  unassignedStudentIds.sort();

  const output: StudentArrangementOutputPayload = {
    workflowKind: "student-arrangement",
    teams,
    unassignedStudentIds,
  };

  // 3. Independent validation pass.
  const validation = validateStudentArrangement({
    workspaceId: options.workspaceId,
    versionNumber: options.versionNumber,
    input: options.input,
    output,
    constraints,
    validatedAt: options.generatedAt,
  });

  let status: SolverRunStatus = "completed";
  if (timedOut) {
    status = "timed_out";
  } else if (!validation.isValid || unassignedStudentIds.length > 0) {
    status = "infeasible";
  }

  const explanations: string[] = [
    `Generated with bounded deterministic heuristic (${STUDENT_GROUPING_ALGORITHM}); global optimality is not guaranteed.`,
    `Formed ${teams.length} team(s) covering ${assignedStudentIds.size} of ${model.eligibleStudents.length} eligible student(s); excluded: ${model.excludedStudents.length}.`,
  ];
  if (sortedLocked.length > 0) {
    explanations.push(`Preserved ${sortedLocked.length} locked team(s).`);
  }
  if (unassignedStudentIds.length > 0) {
    explanations.push(
      `${unassignedStudentIds.length} eligible student(s) could not be placed under current team size bounds.`
    );
  }

  const constraintSetHash = computeConstraintSetHash(constraints);
  const scheduleId = deterministicUuid(
    "student-schedule",
    `${options.workspaceId}:${options.versionNumber}:${constraintSetHash}:${status}`
  );

  const schedule: GeneratedSchedule<"student-arrangement"> = {
    id: scheduleId,
    workspaceId: options.workspaceId,
    versionNumber: options.versionNumber,
    workflowKind: "student-arrangement",
    status,
    output,
    assignments: toStudentAllocationAssignments(options.workspaceId, options.versionNumber, teams),
    hardConstraintsPassed: validation.isValid,
    softScore: validation.softScore,
    explanations,
    metadata: {
      solverVersion: SOLVER_VERSION,
      algorithm: STUDENT_GROUPING_ALGORITHM,
      seed: 0,
      durationMs: 0,
      iterations: Math.min(iterations, maxIterations),
      timedOut,
      constraintSetHash,
      aiAssisted: false,
      generatedBy: options.generatedBy,
      generatedAt: options.generatedAt,
    },
  };

  return { schedule, validation };
}
