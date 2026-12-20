/**
 * Deterministic workflow validation evaluators for CP-37 ValidationService.
 * Uses pure solver primitives and rule definitions from `../solver/index.ts`.
 */

import type {
  ConstraintRule,
  CoursePlannerInputPayload,
  ExamSeatingInputPayload,
  FacultyMember,
  RoomResource,
  StudentArrangementInputPayload,
  StudentArrangementOutputPayload,
  StudentRosterEntry,
  TeacherScheduleInputPayload,
  TeacherScheduleOutputPayload,
  TimeSlot,
  Uuid,
  ValidationFinding,
  ValidationReport,
} from "@/types";
import {
  buildStudentArrangementModel,
  buildValidationReport,
  canRoomHost,
  countConsecutiveSlotRun,
  countIdleGapsInDay,
  createFinding,
  doTimeSlotsOverlap,
  evaluateRules,
  formatRuleExplanation,
  getNormalizedStudentSkills,
  hasRequiredCapabilities,
  isSlotInAvailabilityWindows,
  normalizeResourceKey,
  sortRoomsDeterministically,
  validateCbcsModelCompleteness,
  validateCbcsSchedule,
  validateExamSeating,
  validateExamSeatingModel,
  validateStudentArrangementModel,
  type RuleEngineOutcome,
  type RuleEvaluator,
  type RuleFindingDraft,
} from "../solver/index.ts";

/* -------------------------------------------------------------------------- */
/* Shared Helpers                                                             */
/* -------------------------------------------------------------------------- */

function buildRoomCapabilitiesReason(
  rooms: readonly RoomResource[],
  requiredCapacity: number,
  requiredCapabilities: readonly string[]
): { capacityMiss: boolean; capabilityMiss: boolean } {
  const anyCapableCapacity = rooms.some((r) => r.capacity >= requiredCapacity);
  const anyHasCapabilities = rooms.some(
    (r) => hasRequiredCapabilities(r, requiredCapabilities).satisfied
  );
  return {
    capacityMiss: !anyCapableCapacity,
    capabilityMiss: !anyHasCapabilities || (anyCapableCapacity && anyHasCapabilities),
  };
}

function appendSupplementalFindings(
  report: ValidationReport,
  extras: readonly ValidationFinding[]
): ValidationReport {
  if (extras.length === 0) {
    return report;
  }
  return buildValidationReport({
    workspaceId: report.workspaceId,
    versionNumber: report.versionNumber,
    findings: [...report.findings, ...extras],
    validatedAt: report.validatedAt,
    validatorVersion: report.validatorVersion,
  });
}

/* -------------------------------------------------------------------------- */
/* Pre-Generation CBCS & Exam Input Evaluators                                */
/* -------------------------------------------------------------------------- */

export function validateCbcsInputOnly(params: {
  workspaceId: Uuid;
  versionNumber: number;
  input: CoursePlannerInputPayload;
  constraints: readonly ConstraintRule[];
  validatedAt: string;
}): RuleEngineOutcome {
  const evaluators: Readonly<Record<string, RuleEvaluator<CoursePlannerInputPayload>>> = {
    SYS_INPUT_COMPLETENESS: (data, _rule, def) => {
      const completeness = validateCbcsModelCompleteness(data);
      const filtered = completeness.issues.filter(
        (issue) =>
          issue.code !== "DECIMAL_CREDIT_DISALLOWED" &&
          issue.code !== "DUPLICATE_COURSE_ID" &&
          issue.code !== "DUPLICATE_ROOM_ID" &&
          issue.code !== "DUPLICATE_SLOT_ID" &&
          issue.code !== "NO_COMPATIBLE_ROOM" &&
          issue.code !== "INSUFFICIENT_AVAILABLE_CREDITS"
      );
      return filtered.map((issue) => ({
        ruleCode: def.code,
        entityRefs: issue.entityRefs,
        message: `Input completeness issue (${issue.code}): ${issue.message}`,
        explanation: formatRuleExplanation(def.explanationTemplate, {
          missingField: issue.message,
        }),
      }));
    },

    SYS_DUPLICATE_ENTITY: (data, _rule, def) => {
      const completeness = validateCbcsModelCompleteness(data);
      return completeness.issues
        .filter(
          (i) =>
            i.code === "DUPLICATE_COURSE_ID" ||
            i.code === "DUPLICATE_ROOM_ID" ||
            i.code === "DUPLICATE_SLOT_ID"
        )
        .map((issue) => ({
          ruleCode: def.code,
          entityRefs: issue.entityRefs,
          message: issue.message,
          explanation: issue.message,
        }));
    },

    CBCS_DECIMAL_CREDIT_POLICY: (data, _rule, def) => {
      const completeness = validateCbcsModelCompleteness(data);
      return completeness.issues
        .filter((i) => i.code === "DECIMAL_CREDIT_DISALLOWED")
        .map((issue) => ({
          ruleCode: def.code,
          entityRefs: issue.entityRefs,
          message: issue.message,
          explanation: issue.message,
        }));
    },

    SYS_ROOM_CAPACITY: (data, _rule, def) => {
      if (data.rooms.length === 0) return [];
      const sorted = sortRoomsDeterministically(data.rooms);
      const maxCap = sorted[sorted.length - 1]?.capacity ?? 0;
      const drafts: RuleFindingDraft[] = [];
      for (const course of data.courses) {
        if (course.expectedEnrollment > maxCap) {
          drafts.push({
            ruleCode: def.code,
            entityRefs: [course.id],
            message: `Course ${course.code} enrollment (${course.expectedEnrollment}) exceeds max room capacity (${maxCap}).`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              roomCode: sorted[sorted.length - 1]?.code ?? "N/A",
              capacity: maxCap,
              required: course.expectedEnrollment,
            }),
          });
        }
      }
      return drafts;
    },

    SYS_ROOM_CAPABILITY: (data, _rule, def) => {
      if (data.rooms.length === 0) return [];
      const drafts: RuleFindingDraft[] = [];
      for (const course of data.courses) {
        const compatible = data.rooms.some(
          (room) =>
            canRoomHost(room, course.expectedEnrollment, course.requiredCapabilities).compatible
        );
        if (compatible) continue;
        const { capacityMiss, capabilityMiss } = buildRoomCapabilitiesReason(
          data.rooms,
          course.expectedEnrollment,
          course.requiredCapabilities
        );
        if (capabilityMiss || !capacityMiss) {
          drafts.push({
            ruleCode: def.code,
            entityRefs: [course.id],
            message: `Course ${course.code} has no room matching required capabilities [${course.requiredCapabilities.join(", ")}] and capacity ${course.expectedEnrollment}.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              roomCode: "any room",
              missingCapabilities: course.requiredCapabilities.join(", ") || "combined capacity",
            }),
          });
        }
      }
      return drafts;
    },

    CBCS_COURSE_UNPLACED: (data, _rule, def) => {
      const slotCapacity = data.rooms.length * data.timeSlots.length;
      if (slotCapacity > 0 && data.courses.length > slotCapacity) {
        return [
          {
            ruleCode: def.code,
            entityRefs: data.courses.map((c) => c.id),
            message: `${data.courses.length} courses exceed available room-slot capacity (${slotCapacity}).`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              courseCode: `${data.courses.length} courses`,
            }),
          },
        ];
      }
      return [];
    },

    CBCS_CREDIT_MIN: (data, _rule, def) => {
      const completeness = validateCbcsModelCompleteness(data);
      return completeness.issues
        .filter((i) => i.code === "INSUFFICIENT_AVAILABLE_CREDITS")
        .map((issue) => ({
          ruleCode: def.code,
          entityRefs: issue.entityRefs,
          message: issue.message,
          explanation: issue.message,
        }));
    },
  };

  return evaluateRules(
    {
      workspaceId: params.workspaceId,
      versionNumber: params.versionNumber,
      workflowKind: "course-planner",
      rules: params.constraints,
      data: params.input,
      validatedAt: params.validatedAt,
    },
    evaluators
  );
}

export function validateExamInputOnly(params: {
  workspaceId: Uuid;
  versionNumber: number;
  input: ExamSeatingInputPayload;
  constraints: readonly ConstraintRule[];
  validatedAt: string;
}): RuleEngineOutcome {
  const evaluators: Readonly<Record<string, RuleEvaluator<ExamSeatingInputPayload>>> = {
    SYS_INPUT_COMPLETENESS: (data, _rule, def) => {
      const result = validateExamSeatingModel(data);
      return result.issues
        .filter(
          (i) =>
            i.code !== "INSUFFICIENT_USABLE_SEATS" && i.code !== "INSUFFICIENT_ACCESSIBLE_SEATS"
        )
        .map((issue) => ({
          ruleCode: def.code,
          entityRefs: issue.entityRefs,
          message: issue.message,
          explanation: issue.message,
        }));
    },

    EXAM_ROOM_CAPACITY_EXCEEDED: (data, _rule, def) => {
      const result = validateExamSeatingModel(data);
      return result.issues
        .filter((i) => i.code === "INSUFFICIENT_USABLE_SEATS")
        .map((issue) => ({
          ruleCode: def.code,
          entityRefs: issue.entityRefs,
          message: issue.message,
          explanation: issue.message,
        }));
    },

    EXAM_ACCESSIBLE_SEAT: (data, _rule, def) => {
      const result = validateExamSeatingModel(data);
      return result.issues
        .filter((i) => i.code === "INSUFFICIENT_ACCESSIBLE_SEATS")
        .map((issue) => ({
          ruleCode: def.code,
          entityRefs: issue.entityRefs,
          message: issue.message,
          explanation: issue.message,
        }));
    },
  };

  return evaluateRules(
    {
      workspaceId: params.workspaceId,
      versionNumber: params.versionNumber,
      workflowKind: "exam-seating",
      rules: params.constraints,
      data: params.input,
      validatedAt: params.validatedAt,
    },
    evaluators
  );
}

/* -------------------------------------------------------------------------- */
/* Student Arrangement Evaluators                                             */
/* -------------------------------------------------------------------------- */

interface StudentValidationData {
  readonly input: StudentArrangementInputPayload;
  readonly output: StudentArrangementOutputPayload | null;
}

function countEligibleSkills(
  eligibleStudents: readonly StudentRosterEntry[]
): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const student of eligibleStudents) {
    for (const skill of getNormalizedStudentSkills(student)) {
      counts.set(skill, (counts.get(skill) ?? 0) + 1);
    }
  }
  return counts;
}

function buildStudentEvaluators(): Readonly<Record<string, RuleEvaluator<StudentValidationData>>> {
  return {
    SYS_INPUT_COMPLETENESS: (data, _rule, def) => {
      const modelCheck = validateStudentArrangementModel(data.input);
      return modelCheck.issues
        .filter(
          (i) =>
            i.code !== "DUPLICATE_STUDENT_ID" &&
            i.code !== "DUPLICATE_STUDENT_NUMBER" &&
            i.code !== "REMAINDER_IMPOSSIBLE" &&
            i.code !== "INSUFFICIENT_STUDENTS_FOR_TEAM"
        )
        .map((issue) => ({
          ruleCode: def.code,
          entityRefs: issue.entityRefs,
          message: issue.message,
          explanation: issue.message,
        }));
    },

    SYS_DUPLICATE_ENTITY: (data, _rule, def) => {
      const modelCheck = validateStudentArrangementModel(data.input);
      return modelCheck.issues
        .filter((i) => i.code === "DUPLICATE_STUDENT_ID" || i.code === "DUPLICATE_STUDENT_NUMBER")
        .map((issue) => ({
          ruleCode: def.code,
          entityRefs: issue.entityRefs,
          message: issue.message,
          explanation: issue.message,
        }));
    },

    STU_REMAINDER_POLICY: (data, _rule, def) => {
      const model = buildStudentArrangementModel(data.input);
      const drafts: RuleFindingDraft[] = [];
      if (model.hasRemainder && !data.input.policy.allowRemainderTeam) {
        drafts.push({
          ruleCode: def.code,
          entityRefs: [],
          message: `${model.eligibleStudents.length} students cannot form equal [${data.input.policy.minSize}, ${data.input.policy.maxSize}] teams when remainder teams are disallowed.`,
          explanation: formatRuleExplanation(def.explanationTemplate, {
            minSize: data.input.policy.minSize,
          }),
        });
      }
      if (!data.output) return drafts;

      const remainderTeams = data.output.teams.filter(
        (t) => t.memberStudentIds.length < data.input.policy.minSize
      );
      if (remainderTeams.length > 0 && !data.input.policy.allowRemainderTeam) {
        for (const team of remainderTeams) {
          drafts.push({
            ruleCode: def.code,
            entityRefs: [team.teamId, ...team.memberStudentIds],
            message: `Team "${team.teamLabel}" has ${team.memberStudentIds.length} member(s), violating disallow-remainder policy.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              minSize: data.input.policy.minSize,
            }),
          });
        }
      } else if (remainderTeams.length > 1) {
        drafts.push({
          ruleCode: def.code,
          entityRefs: remainderTeams.map((t) => t.teamId),
          message: `${remainderTeams.length} under-sized remainder teams exist (at most 1 allowed).`,
          explanation: formatRuleExplanation(def.explanationTemplate, {
            minSize: data.input.policy.minSize,
          }),
        });
      }
      return drafts;
    },

    STU_STUDENT_UNIQUE: (data, _rule, def) => {
      if (!data.output) return [];
      const seen = new Map<Uuid, Uuid[]>();
      for (const team of data.output.teams) {
        for (const studentId of team.memberStudentIds) {
          const list = seen.get(studentId) ?? [];
          list.push(team.teamId);
          seen.set(studentId, list);
        }
      }
      const drafts: RuleFindingDraft[] = [];
      for (const [studentId, teamIds] of seen.entries()) {
        if (teamIds.length > 1) {
          drafts.push({
            ruleCode: def.code,
            entityRefs: [studentId, ...teamIds],
            message: `Student ${studentId} appears in ${teamIds.length} team placements.`,
            explanation: formatRuleExplanation(def.explanationTemplate, { studentId }),
          });
        }
      }
      return drafts;
    },

    STU_EXCLUDED_STUDENT: (data, _rule, def) => {
      if (!data.output) return [];
      const model = buildStudentArrangementModel(data.input);
      const excludedIds = new Set(model.excludedStudents.map((s) => s.id));
      const drafts: RuleFindingDraft[] = [];
      for (const team of data.output.teams) {
        for (const studentId of team.memberStudentIds) {
          if (excludedIds.has(studentId)) {
            drafts.push({
              ruleCode: def.code,
              entityRefs: [studentId, team.teamId],
              message: `Excluded student ${studentId} was assigned to team "${team.teamLabel}".`,
              explanation: formatRuleExplanation(def.explanationTemplate, { studentId }),
            });
          }
        }
      }
      return drafts;
    },

    STU_STUDENT_UNASSIGNED: (data, _rule, def) => {
      if (!data.output) return [];
      const model = buildStudentArrangementModel(data.input);
      const assigned = new Set<Uuid>();
      for (const team of data.output.teams) {
        for (const sid of team.memberStudentIds) assigned.add(sid);
      }
      const missingIds = new Set<Uuid>(data.output.unassignedStudentIds);
      for (const student of model.eligibleStudents) {
        if (!assigned.has(student.id)) {
          missingIds.add(student.id);
        }
      }
      return [...missingIds].map((studentId) => ({
        ruleCode: def.code,
        entityRefs: [studentId],
        message: `Eligible student ${studentId} was not assigned to any team.`,
        explanation: formatRuleExplanation(def.explanationTemplate, { studentId }),
      }));
    },

    STU_TEAM_SIZE_MIN: (data, _rule, def) => {
      if (!data.output) return [];
      const { minSize, allowRemainderTeam } = data.input.policy;
      const smallTeams = data.output.teams.filter((t) => t.memberStudentIds.length < minSize);
      if (allowRemainderTeam && smallTeams.length <= 1) {
        return [];
      }
      return smallTeams.map((team) => ({
        ruleCode: def.code,
        entityRefs: [team.teamId],
        message: `Team "${team.teamLabel}" size (${team.memberStudentIds.length}) is below minimum (${minSize}).`,
        explanation: formatRuleExplanation(def.explanationTemplate, {
          teamLabel: team.teamLabel,
          size: team.memberStudentIds.length,
          minSize,
        }),
      }));
    },

    STU_TEAM_SIZE_MAX: (data, _rule, def) => {
      if (!data.output) return [];
      const { maxSize } = data.input.policy;
      return data.output.teams
        .filter((t) => t.memberStudentIds.length > maxSize)
        .map((team) => ({
          ruleCode: def.code,
          entityRefs: [team.teamId],
          message: `Team "${team.teamLabel}" size (${team.memberStudentIds.length}) exceeds maximum (${maxSize}).`,
          explanation: formatRuleExplanation(def.explanationTemplate, {
            teamLabel: team.teamLabel,
            size: team.memberStudentIds.length,
            maxSize,
          }),
        }));
    },

    STU_REQUIRED_SKILL_COVERAGE: (data, _rule, def) => {
      const model = buildStudentArrangementModel(data.input);
      if (model.requiredSkillsNormalized.length === 0) return [];

      if (!data.output) {
        if (model.targetTeamCount <= 0) return [];
        const counts = countEligibleSkills(model.eligibleStudents);
        const drafts: RuleFindingDraft[] = [];
        for (const skill of model.requiredSkillsNormalized) {
          const holders = counts.get(skill) ?? 0;
          if (holders < model.targetTeamCount) {
            drafts.push({
              ruleCode: def.code,
              entityRefs: [],
              message: `Only ${holders} student(s) hold required skill "${skill}" for ${model.targetTeamCount} teams.`,
              explanation: formatRuleExplanation(def.explanationTemplate, {
                teamLabel: `${model.targetTeamCount} teams`,
                missingSkills: skill,
              }),
            });
          }
        }
        return drafts;
      }

      const drafts: RuleFindingDraft[] = [];
      for (const team of data.output.teams) {
        const covered = new Set<string>();
        for (const sid of team.memberStudentIds) {
          const student = model.studentById.get(sid);
          if (student) {
            for (const sk of getNormalizedStudentSkills(student)) covered.add(sk);
          }
        }
        for (const sk of team.coveredSkills) {
          covered.add(normalizeResourceKey(sk));
        }
        const missing = model.requiredSkillsNormalized.filter((req) => !covered.has(req));
        if (missing.length > 0) {
          drafts.push({
            ruleCode: def.code,
            entityRefs: [team.teamId],
            message: `Team "${team.teamLabel}" lacks required skills: ${missing.join(", ")}.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              teamLabel: team.teamLabel,
              missingSkills: missing.join(", "),
            }),
          });
        }
      }
      return drafts;
    },

    STU_COHORT_DIVERSITY: (data, _rule, def) => {
      if (!data.output) return [];
      const model = buildStudentArrangementModel(data.input);
      const distinctAllCohorts = new Set(model.eligibleStudents.map((s) => s.cohort.trim()));
      if (distinctAllCohorts.size <= 1) return [];

      const drafts: RuleFindingDraft[] = [];
      for (const team of data.output.teams) {
        if (team.memberStudentIds.length < 2) continue;
        const teamCohorts = new Set<string>();
        for (const sid of team.memberStudentIds) {
          const st = model.studentById.get(sid);
          if (st) teamCohorts.add(st.cohort.trim());
        }
        if (teamCohorts.size <= 1) {
          drafts.push({
            ruleCode: def.code,
            entityRefs: [team.teamId],
            message: `Team "${team.teamLabel}" contains members from only one cohort.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              teamLabel: team.teamLabel,
            }),
          });
        }
      }
      return drafts;
    },
  };
}

export function validateStudentArrangementAll(params: {
  workspaceId: Uuid;
  versionNumber: number;
  input: StudentArrangementInputPayload;
  output: StudentArrangementOutputPayload | null;
  constraints: readonly ConstraintRule[];
  validatedAt: string;
}): RuleEngineOutcome {
  return evaluateRules<StudentValidationData>(
    {
      workspaceId: params.workspaceId,
      versionNumber: params.versionNumber,
      workflowKind: "student-arrangement",
      rules: params.constraints,
      data: { input: params.input, output: params.output },
      validatedAt: params.validatedAt,
    },
    buildStudentEvaluators()
  );
}

/* -------------------------------------------------------------------------- */
/* Teacher Schedule Evaluators                                                */
/* -------------------------------------------------------------------------- */

interface TeacherValidationData {
  readonly input: TeacherScheduleInputPayload;
  readonly output: TeacherScheduleOutputPayload | null;
  readonly facultyById: ReadonlyMap<Uuid, FacultyMember>;
  readonly roomById: ReadonlyMap<Uuid, RoomResource>;
  readonly slotById: ReadonlyMap<Uuid, TimeSlot>;
  readonly reqById: ReadonlyMap<Uuid, TeacherScheduleInputPayload["requirements"][number]>;
}

function findTeacherDuplicateIssues(input: TeacherScheduleInputPayload): RuleFindingDraft[] {
  const drafts: RuleFindingDraft[] = [];
  const seenIds = new Set<Uuid>();
  const checkId = (id: Uuid, label: string) => {
    if (seenIds.has(id)) {
      drafts.push({
        ruleCode: "SYS_DUPLICATE_ENTITY",
        entityRefs: [id],
        message: `Duplicate ${label} ID "${id}".`,
        explanation: `Duplicate ${label} ID "${id}" detected in teacher schedule input.`,
      });
    }
    seenIds.add(id);
  };
  for (const f of input.faculty) checkId(f.id, "faculty");
  for (const r of input.requirements) checkId(r.id, "requirement");
  for (const rm of input.rooms) checkId(rm.id, "room");
  for (const sl of input.timeSlots) checkId(sl.id, "time slot");
  return drafts;
}

function buildTeacherEvaluators(): Readonly<Record<string, RuleEvaluator<TeacherValidationData>>> {
  return {
    SYS_INPUT_COMPLETENESS: (data, _rule, def) => {
      const drafts: RuleFindingDraft[] = [];
      if (!data.input.academicTerm.trim()) {
        drafts.push({
          ruleCode: def.code,
          entityRefs: [],
          message: "Academic term is required.",
          explanation: formatRuleExplanation(def.explanationTemplate, {
            missingField: "academicTerm",
          }),
        });
      }
      if (
        data.input.faculty.length === 0 ||
        data.input.requirements.length === 0 ||
        data.input.rooms.length === 0 ||
        data.input.timeSlots.length === 0
      ) {
        drafts.push({
          ruleCode: def.code,
          entityRefs: [],
          message: "Faculty, teaching requirements, rooms, and time slots must all be non-empty.",
          explanation: formatRuleExplanation(def.explanationTemplate, {
            missingField: "faculty/requirements/rooms/timeSlots",
          }),
        });
      }
      for (const req of data.input.requirements) {
        if (!data.facultyById.has(req.facultyId)) {
          drafts.push({
            ruleCode: def.code,
            entityRefs: [req.id, req.facultyId],
            message: `Requirement ${req.courseCode} references unknown faculty ${req.facultyId}.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              missingField: `faculty ${req.facultyId}`,
            }),
          });
        }
      }
      return drafts;
    },

    SYS_DUPLICATE_ENTITY: (data) => findTeacherDuplicateIssues(data.input),

    SYS_ROOM_CAPACITY: (data, _rule, def) => {
      if (data.input.rooms.length === 0) return [];
      const sorted = sortRoomsDeterministically(data.input.rooms);
      const maxCap = sorted[sorted.length - 1]?.capacity ?? 0;
      const drafts: RuleFindingDraft[] = [];

      if (!data.output) {
        for (const req of data.input.requirements) {
          if (req.classSize > maxCap) {
            drafts.push({
              ruleCode: def.code,
              entityRefs: [req.id],
              message: `Requirement ${req.courseCode} class size (${req.classSize}) exceeds max room capacity (${maxCap}).`,
              explanation: formatRuleExplanation(def.explanationTemplate, {
                roomCode: sorted[sorted.length - 1]?.code ?? "N/A",
                capacity: maxCap,
                required: req.classSize,
              }),
            });
          }
        }
        return drafts;
      }

      for (const a of data.output.assignments) {
        const room = data.roomById.get(a.roomId);
        const req = data.reqById.get(a.requirementId);
        if (!room || !req) continue;
        if (req.classSize > room.capacity) {
          drafts.push({
            ruleCode: def.code,
            entityRefs: [a.assignmentId, room.id, req.id],
            message: `Room ${room.code} capacity (${room.capacity}) exceeded by ${req.courseCode} (${req.classSize}).`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              roomCode: room.code,
              capacity: room.capacity,
              required: req.classSize,
            }),
          });
        }
      }
      return drafts;
    },

    SYS_ROOM_CAPABILITY: (data, _rule, def) => {
      if (data.input.rooms.length === 0) return [];
      const drafts: RuleFindingDraft[] = [];

      if (!data.output) {
        for (const req of data.input.requirements) {
          const ok = data.input.rooms.some(
            (r) => canRoomHost(r, req.classSize, req.requiredCapabilities).compatible
          );
          if (!ok) {
            drafts.push({
              ruleCode: def.code,
              entityRefs: [req.id],
              message: `No room provides capabilities [${req.requiredCapabilities.join(", ")}] for ${req.courseCode}.`,
              explanation: formatRuleExplanation(def.explanationTemplate, {
                roomCode: "any room",
                missingCapabilities: req.requiredCapabilities.join(", "),
              }),
            });
          }
        }
        return drafts;
      }

      for (const a of data.output.assignments) {
        const room = data.roomById.get(a.roomId);
        const req = data.reqById.get(a.requirementId);
        if (!room || !req) continue;
        const check = hasRequiredCapabilities(room, req.requiredCapabilities);
        if (!check.satisfied) {
          drafts.push({
            ruleCode: def.code,
            entityRefs: [a.assignmentId, room.id, req.id],
            message: `Room ${room.code} lacks capabilities [${check.missing.join(", ")}] for ${req.courseCode}.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              roomCode: room.code,
              missingCapabilities: check.missing.join(", "),
            }),
          });
        }
      }
      return drafts;
    },

    SYS_ROOM_TIME_OVERLAP: (data, _rule, def) => {
      if (!data.output) return [];
      const drafts: RuleFindingDraft[] = [];
      const items = data.output.assignments;
      for (let i = 0; i < items.length; i += 1) {
        for (let j = i + 1; j < items.length; j += 1) {
          const a = items[i]!;
          const b = items[j]!;
          if (a.roomId !== b.roomId) continue;
          const slotA = data.slotById.get(a.slotId);
          const slotB = data.slotById.get(b.slotId);
          if (a.slotId === b.slotId || (slotA && slotB && doTimeSlotsOverlap(slotA, slotB))) {
            drafts.push({
              ruleCode: def.code,
              entityRefs: [a.assignmentId, b.assignmentId, a.roomId],
              message: `Room ${data.roomById.get(a.roomId)?.code ?? a.roomId} double-booked across overlapping slots.`,
              explanation: formatRuleExplanation(def.explanationTemplate, {
                roomCode: data.roomById.get(a.roomId)?.code ?? a.roomId,
                slotLabel: slotA?.label ?? a.slotId,
              }),
            });
          }
        }
      }
      return drafts;
    },

    TCH_FACULTY_OVERLAP: (data, _rule, def) => {
      if (!data.output) return [];
      const drafts: RuleFindingDraft[] = [];
      const items = data.output.assignments;
      for (let i = 0; i < items.length; i += 1) {
        for (let j = i + 1; j < items.length; j += 1) {
          const a = items[i]!;
          const b = items[j]!;
          if (a.facultyId !== b.facultyId) continue;
          const slotA = data.slotById.get(a.slotId);
          const slotB = data.slotById.get(b.slotId);
          if (a.slotId === b.slotId || (slotA && slotB && doTimeSlotsOverlap(slotA, slotB))) {
            const fac = data.facultyById.get(a.facultyId);
            drafts.push({
              ruleCode: def.code,
              entityRefs: [a.facultyId, a.assignmentId, b.assignmentId],
              message: `Faculty ${fac?.facultyCode ?? a.facultyId} has overlapping teaching assignments.`,
              explanation: formatRuleExplanation(def.explanationTemplate, {
                facultyCode: fac?.facultyCode ?? a.facultyId,
                slotLabel: slotA?.label ?? a.slotId,
              }),
            });
          }
        }
      }
      return drafts;
    },

    TCH_CLASS_GROUP_OVERLAP: (data, _rule, def) => {
      if (!data.output) return [];
      const drafts: RuleFindingDraft[] = [];
      const items = data.output.assignments;
      for (let i = 0; i < items.length; i += 1) {
        for (let j = i + 1; j < items.length; j += 1) {
          const a = items[i]!;
          const b = items[j]!;
          if (normalizeResourceKey(a.classGroup) !== normalizeResourceKey(b.classGroup)) continue;
          const slotA = data.slotById.get(a.slotId);
          const slotB = data.slotById.get(b.slotId);
          if (a.slotId === b.slotId || (slotA && slotB && doTimeSlotsOverlap(slotA, slotB))) {
            drafts.push({
              ruleCode: def.code,
              entityRefs: [a.assignmentId, b.assignmentId],
              message: `Class group "${a.classGroup}" has overlapping sessions.`,
              explanation: formatRuleExplanation(def.explanationTemplate, {
                classGroup: a.classGroup,
                slotLabel: slotA?.label ?? a.slotId,
              }),
            });
          }
        }
      }
      return drafts;
    },

    TCH_FACULTY_UNAVAILABLE: (data, _rule, def) => {
      const drafts: RuleFindingDraft[] = [];
      if (!data.output) {
        const requestedByFac = new Map<Uuid, number>();
        for (const req of data.input.requirements) {
          requestedByFac.set(
            req.facultyId,
            (requestedByFac.get(req.facultyId) ?? 0) + req.sessionsPerWeek
          );
        }
        for (const fac of data.input.faculty) {
          const availSlots = data.input.timeSlots.filter((s) =>
            isSlotInAvailabilityWindows(s, fac.availableWindows)
          );
          const requested = requestedByFac.get(fac.id) ?? 0;
          if (requested > availSlots.length) {
            drafts.push({
              ruleCode: def.code,
              entityRefs: [fac.id],
              message: `Faculty ${fac.facultyCode} requires ${requested} session(s) but only has ${availSlots.length} available slot(s).`,
              explanation: formatRuleExplanation(def.explanationTemplate, {
                facultyCode: fac.facultyCode,
                slotLabel: `${availSlots.length} available slots`,
              }),
            });
          }
        }
        return drafts;
      }

      for (const a of data.output.assignments) {
        const fac = data.facultyById.get(a.facultyId);
        const slot = data.slotById.get(a.slotId);
        if (!fac || !slot) continue;
        if (!isSlotInAvailabilityWindows(slot, fac.availableWindows)) {
          drafts.push({
            ruleCode: def.code,
            entityRefs: [fac.id, a.assignmentId, slot.id],
            message: `Faculty ${fac.facultyCode} scheduled in unavailable slot ${slot.code}.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              facultyCode: fac.facultyCode,
              slotLabel: slot.label,
            }),
          });
        }
      }
      return drafts;
    },

    TCH_MAX_CONSECUTIVE_HOURS: (data, _rule, def) => {
      if (!data.output) return [];
      const drafts: RuleFindingDraft[] = [];
      for (const fac of data.input.faculty) {
        const facSlots = data.output.assignments
          .filter((a) => a.facultyId === fac.id)
          .map((a) => data.slotById.get(a.slotId))
          .filter((s): s is TimeSlot => Boolean(s));
        const maxRun = countConsecutiveSlotRun(facSlots);
        if (maxRun > fac.maxConsecutiveHours) {
          drafts.push({
            ruleCode: def.code,
            entityRefs: [fac.id],
            message: `Faculty ${fac.facultyCode} has ${maxRun} consecutive sessions (max ${fac.maxConsecutiveHours}).`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              facultyCode: fac.facultyCode,
              consecutive: maxRun,
              maxConsecutive: fac.maxConsecutiveHours,
            }),
          });
        }
      }
      return drafts;
    },

    TCH_MAX_WEEKLY_HOURS: (data, _rule, def) => {
      const counts = new Map<Uuid, number>();
      if (!data.output) {
        for (const req of data.input.requirements) {
          counts.set(req.facultyId, (counts.get(req.facultyId) ?? 0) + req.sessionsPerWeek);
        }
      } else {
        for (const a of data.output.assignments) {
          counts.set(a.facultyId, (counts.get(a.facultyId) ?? 0) + 1);
        }
      }

      const drafts: RuleFindingDraft[] = [];
      for (const fac of data.input.faculty) {
        const hours = counts.get(fac.id) ?? 0;
        if (hours > fac.maxWeeklyHours) {
          drafts.push({
            ruleCode: def.code,
            entityRefs: [fac.id],
            message: `Faculty ${fac.facultyCode} load (${hours}h) exceeds maxWeeklyHours (${fac.maxWeeklyHours}h).`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              facultyCode: fac.facultyCode,
              hours,
              maxHours: fac.maxWeeklyHours,
            }),
          });
        }
      }
      return drafts;
    },

    TCH_MIN_WEEKLY_HOURS: (data, _rule, def) => {
      if (!data.output) return [];
      const counts = new Map<Uuid, number>();
      for (const a of data.output.assignments) {
        counts.set(a.facultyId, (counts.get(a.facultyId) ?? 0) + 1);
      }
      const drafts: RuleFindingDraft[] = [];
      for (const fac of data.input.faculty) {
        const hours = counts.get(fac.id) ?? 0;
        if (hours < fac.minWeeklyHours) {
          drafts.push({
            ruleCode: def.code,
            entityRefs: [fac.id],
            message: `Faculty ${fac.facultyCode} load (${hours}h) is below minWeeklyHours (${fac.minWeeklyHours}h).`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              facultyCode: fac.facultyCode,
              hours,
              minHours: fac.minWeeklyHours,
            }),
          });
        }
      }
      return drafts;
    },

    TCH_REQUIREMENT_UNSCHEDULED: (data, _rule, def) => {
      if (!data.output) return [];
      const scheduledCounts = new Map<Uuid, number>();
      for (const a of data.output.assignments) {
        scheduledCounts.set(a.requirementId, (scheduledCounts.get(a.requirementId) ?? 0) + 1);
      }
      const drafts: RuleFindingDraft[] = [];
      const flagged = new Set<Uuid>();
      for (const req of data.input.requirements) {
        const count = scheduledCounts.get(req.id) ?? 0;
        if (count < req.sessionsPerWeek || data.output.unscheduledRequirementIds.includes(req.id)) {
          flagged.add(req.id);
          drafts.push({
            ruleCode: def.code,
            entityRefs: [req.id, req.facultyId],
            message: `Requirement ${req.courseCode} (${req.classGroup}) scheduled ${count}/${req.sessionsPerWeek} sessions.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              courseCode: req.courseCode,
              classGroup: req.classGroup,
            }),
          });
        }
      }
      for (const unscheduledId of data.output.unscheduledRequirementIds) {
        if (!flagged.has(unscheduledId)) {
          drafts.push({
            ruleCode: def.code,
            entityRefs: [unscheduledId],
            message: `Requirement ${unscheduledId} remains unscheduled.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              courseCode: unscheduledId,
              classGroup: "unknown",
            }),
          });
        }
      }
      return drafts;
    },

    TCH_MINIMIZE_IDLE_GAPS: (data, _rule, def) => {
      if (!data.output) return [];
      const drafts: RuleFindingDraft[] = [];
      for (const fac of data.input.faculty) {
        const facSlots = data.output.assignments
          .filter((a) => a.facultyId === fac.id)
          .map((a) => data.slotById.get(a.slotId))
          .filter((s): s is TimeSlot => Boolean(s));
        const gaps = countIdleGapsInDay(facSlots);
        if (gaps > 0) {
          drafts.push({
            ruleCode: def.code,
            entityRefs: [fac.id],
            message: `Faculty ${fac.facultyCode} schedule has ${gaps} same-day idle gap(s).`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              facultyCode: fac.facultyCode,
              gaps,
            }),
          });
        }
      }
      return drafts;
    },
  };
}

export function validateTeacherScheduleAll(params: {
  workspaceId: Uuid;
  versionNumber: number;
  input: TeacherScheduleInputPayload;
  output: TeacherScheduleOutputPayload | null;
  constraints: readonly ConstraintRule[];
  validatedAt: string;
}): RuleEngineOutcome {
  return evaluateRules<TeacherValidationData>(
    {
      workspaceId: params.workspaceId,
      versionNumber: params.versionNumber,
      workflowKind: "teacher-schedule",
      rules: params.constraints,
      data: {
        input: params.input,
        output: params.output,
        facultyById: new Map(params.input.faculty.map((f) => [f.id, f])),
        roomById: new Map(params.input.rooms.map((r) => [r.id, r])),
        slotById: new Map(params.input.timeSlots.map((s) => [s.id, s])),
        reqById: new Map(params.input.requirements.map((r) => [r.id, r])),
      },
      validatedAt: params.validatedAt,
    },
    buildTeacherEvaluators()
  );
}

/* -------------------------------------------------------------------------- */
/* Unified Dispatch                                                           */
/* -------------------------------------------------------------------------- */

export function runDeterministicWorkspaceValidation(params: {
  workspaceId: Uuid;
  versionNumber: number;
  workflowKind:
    | CoursePlannerInputPayload["workflowKind"]
    | StudentArrangementInputPayload["workflowKind"]
    | ExamSeatingInputPayload["workflowKind"]
    | TeacherScheduleInputPayload["workflowKind"];
  datasetPayload:
    | CoursePlannerInputPayload
    | StudentArrangementInputPayload
    | ExamSeatingInputPayload
    | TeacherScheduleInputPayload
    | null;
  scheduleOutput: CoursePlannerInputPayload["workflowKind"] extends never ? never : unknown;
  constraints: readonly ConstraintRule[];
  validatedAt: string;
}): ValidationReport {
  const supplemental: ValidationFinding[] = [];
  const pendingRules = params.constraints.filter(
    (rule) => rule.confirmationStatus === "pending_confirmation"
  );
  if (pendingRules.length > 0) {
    supplemental.push(
      createFinding({
        workspaceId: params.workspaceId,
        versionNumber: params.versionNumber,
        ruleCode: "UNCONFIRMED_CONSTRAINTS",
        severity: "warning",
        entityRefs: pendingRules.map((r) => r.id),
        message: `${pendingRules.length} constraint(s) await user confirmation.`,
        explanation: "Unconfirmed AI-proposed rules do not take effect until confirmed.",
        suggestedAction: "Confirm or reject pending constraints before final approval.",
      })
    );
  }

  if (!params.datasetPayload) {
    supplemental.push(
      createFinding({
        workspaceId: params.workspaceId,
        versionNumber: params.versionNumber,
        ruleCode: "MISSING_INPUT_DATASET",
        severity: "error",
        entityRefs: [params.workspaceId],
        message: "Input dataset is required before validation.",
        explanation: "Load a demo dataset or import/enter workflow inputs first.",
        suggestedAction: "Upload a CSV/document or load a synthetic demo dataset.",
      })
    );
    return buildValidationReport({
      workspaceId: params.workspaceId,
      versionNumber: params.versionNumber,
      findings: supplemental,
      validatedAt: params.validatedAt,
    });
  }

  if (params.datasetPayload.workflowKind !== params.workflowKind) {
    supplemental.push(
      createFinding({
        workspaceId: params.workspaceId,
        versionNumber: params.versionNumber,
        ruleCode: "SYS_INPUT_COMPLETENESS",
        severity: "error",
        entityRefs: [params.workspaceId],
        message: `Dataset workflowKind "${params.datasetPayload.workflowKind}" does not match workspace "${params.workflowKind}".`,
        explanation: "Workspace dataset payload must match the workspace workflow kind.",
      })
    );
    return buildValidationReport({
      workspaceId: params.workspaceId,
      versionNumber: params.versionNumber,
      findings: supplemental,
      validatedAt: params.validatedAt,
    });
  }

  const output = params.scheduleOutput as { workflowKind: string } | null;
  if (output && output.workflowKind !== params.workflowKind) {
    supplemental.push(
      createFinding({
        workspaceId: params.workspaceId,
        versionNumber: params.versionNumber,
        ruleCode: "SYS_INPUT_COMPLETENESS",
        severity: "error",
        entityRefs: [params.workspaceId],
        message: `Schedule workflowKind "${output.workflowKind}" does not match workspace "${params.workflowKind}".`,
        explanation: "Generated schedule output must match the workspace workflow kind.",
      })
    );
    return buildValidationReport({
      workspaceId: params.workspaceId,
      versionNumber: params.versionNumber,
      findings: supplemental,
      validatedAt: params.validatedAt,
    });
  }

  let outcome: RuleEngineOutcome;
  switch (params.datasetPayload.workflowKind) {
    case "course-planner":
      outcome =
        output && output.workflowKind === "course-planner"
          ? validateCbcsSchedule({
              workspaceId: params.workspaceId,
              versionNumber: params.versionNumber,
              input: params.datasetPayload,
              output: output as Parameters<typeof validateCbcsSchedule>[0]["output"],
              constraints: params.constraints,
              validatedAt: params.validatedAt,
            })
          : validateCbcsInputOnly({
              workspaceId: params.workspaceId,
              versionNumber: params.versionNumber,
              input: params.datasetPayload,
              constraints: params.constraints,
              validatedAt: params.validatedAt,
            });
      break;

    case "exam-seating":
      outcome =
        output && output.workflowKind === "exam-seating"
          ? validateExamSeating({
              workspaceId: params.workspaceId,
              versionNumber: params.versionNumber,
              input: params.datasetPayload,
              output: output as Parameters<typeof validateExamSeating>[0]["output"],
              constraints: params.constraints,
              validatedAt: params.validatedAt,
            })
          : validateExamInputOnly({
              workspaceId: params.workspaceId,
              versionNumber: params.versionNumber,
              input: params.datasetPayload,
              constraints: params.constraints,
              validatedAt: params.validatedAt,
            });
      break;

    case "student-arrangement":
      outcome = validateStudentArrangementAll({
        workspaceId: params.workspaceId,
        versionNumber: params.versionNumber,
        input: params.datasetPayload,
        output:
          output && output.workflowKind === "student-arrangement"
            ? (output as StudentArrangementOutputPayload)
            : null,
        constraints: params.constraints,
        validatedAt: params.validatedAt,
      });
      break;

    case "teacher-schedule":
      outcome = validateTeacherScheduleAll({
        workspaceId: params.workspaceId,
        versionNumber: params.versionNumber,
        input: params.datasetPayload,
        output:
          output && output.workflowKind === "teacher-schedule"
            ? (output as TeacherScheduleOutputPayload)
            : null,
        constraints: params.constraints,
        validatedAt: params.validatedAt,
      });
      break;
  }

  return appendSupplementalFindings(outcome.report, supplemental);
}
