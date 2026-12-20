/**
 * Deterministic Teacher Class Schedule validator and bounded heuristic generator (CP-61).
 *
 * Assigns teaching sessions to faculty, rooms, and time slots while enforcing
 * faculty availability windows, weekly/consecutive workload caps, room capacity &
 * capability, and no-overlap rules for rooms, faculty, and class groups.
 *
 * Pure module: reuses CP-51 (`evaluateRules`), CP-52 (`time-resources`),
 * and CP-60 (`teacher-model`).
 */

import type {
  AllocationAssignment,
  ConstraintRule,
  DayOfWeek,
  GeneratedSchedule,
  IsoTimestamp,
  SolverRunStatus,
  TeacherScheduleInputPayload,
  TeacherScheduleOutputPayload,
  TeachingAssignment,
  TeachingRequirement,
  TimeSlot,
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
  buildTeacherScheduleModel,
  validateTeacherScheduleModel,
  type TeacherScheduleModel,
} from "./teacher-model.ts";
import {
  countConsecutiveSlotRun,
  countIdleGapsInDay,
  doTimeSlotsOverlap,
  hasRequiredCapabilities,
} from "./time-resources.ts";

export const TEACHER_GENERATOR_ALGORITHM = "teacher-timetable-mrv-v1" as const;

export interface ValidateTeacherScheduleInput {
  readonly workspaceId: Uuid;
  readonly versionNumber: number;
  readonly input: TeacherScheduleInputPayload;
  readonly output: TeacherScheduleOutputPayload;
  readonly constraints?: readonly ConstraintRule[];
  readonly validatedAt: IsoTimestamp;
}

export interface GenerateTeacherScheduleOptions {
  readonly workspaceId: Uuid;
  readonly versionNumber: number;
  readonly input: TeacherScheduleInputPayload;
  readonly constraints?: readonly ConstraintRule[];
  readonly lockedAssignments?: readonly TeachingAssignment[];
  readonly maxIterations?: number;
  readonly generatedBy: Uuid;
  readonly generatedAt: IsoTimestamp;
}

export interface GenerateTeacherScheduleResult {
  readonly schedule: GeneratedSchedule<"teacher-schedule">;
  readonly validation: RuleEngineOutcome;
}

interface TeacherValidationData {
  readonly model: TeacherScheduleModel;
  readonly input: TeacherScheduleInputPayload;
  readonly output: TeacherScheduleOutputPayload;
}

/* -------------------------------------------------------------------------- */
/* Validator                                                                  */
/* -------------------------------------------------------------------------- */

function buildTeacherEvaluators(): Readonly<Record<string, RuleEvaluator<TeacherValidationData>>> {
  return {
    SYS_INPUT_COMPLETENESS: (data, _rule, def) => {
      const result = validateTeacherScheduleModel(data.input);
      return result.issues.map((issue): RuleFindingDraft => ({
        ruleCode: def.code,
        entityRefs: issue.entityRefs,
        message: `Input completeness issue (${issue.code}).`,
        explanation: formatRuleExplanation(def.explanationTemplate, {
          missingField: issue.message,
        }),
      }));
    },

    SYS_ROOM_CAPACITY: (data, _rule, def) => {
      const findings: RuleFindingDraft[] = [];
      for (const assign of data.output.assignments) {
        const room = data.model.roomById.get(assign.roomId);
        const req = data.model.requirementById.get(assign.requirementId);
        if (!room || !req) {
          continue;
        }
        if (req.classSize > room.capacity) {
          findings.push({
            ruleCode: def.code,
            entityRefs: [req.id, room.id, assign.slotId],
            message: `Room ${room.code} capacity (${room.capacity}) exceeded by ${req.courseCode} (${req.classSize}).`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              roomCode: room.code,
              capacity: room.capacity,
              required: req.classSize,
            }),
          });
        }
      }
      return findings;
    },

    SYS_ROOM_CAPABILITY: (data, _rule, def) => {
      const findings: RuleFindingDraft[] = [];
      for (const assign of data.output.assignments) {
        const room = data.model.roomById.get(assign.roomId);
        const req = data.model.requirementById.get(assign.requirementId);
        if (!room || !req) {
          continue;
        }
        const check = hasRequiredCapabilities(room, req.requiredCapabilities);
        for (const missingCap of check.missing) {
          findings.push({
            ruleCode: def.code,
            entityRefs: [req.id, room.id, assign.slotId],
            message: `Room ${room.code} lacks capability "${missingCap}" for ${req.courseCode}.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              roomCode: room.code,
              missingCapability: missingCap,
              entityLabel: `${req.courseCode} (${req.classGroup})`,
            }),
          });
        }
      }
      return findings;
    },

    SYS_ROOM_TIME_OVERLAP: (data, _rule, def) => {
      const findings: RuleFindingDraft[] = [];
      const sorted = [...data.output.assignments].sort(
        (a, b) => a.roomId.localeCompare(b.roomId) || a.assignmentId.localeCompare(b.assignmentId)
      );
      for (let i = 0; i < sorted.length; i += 1) {
        const a = sorted[i];
        if (!a) {
          continue;
        }
        const room = data.model.roomById.get(a.roomId);
        const slotA = data.model.slotById.get(a.slotId);
        if (!room || !slotA) {
          continue;
        }
        for (let j = i + 1; j < sorted.length; j += 1) {
          const b = sorted[j];
          if (!b || a.roomId !== b.roomId) {
            continue;
          }
          const slotB = data.model.slotById.get(b.slotId);
          if (slotB && doTimeSlotsOverlap(slotA, slotB)) {
            findings.push({
              ruleCode: def.code,
              entityRefs: [a.requirementId, b.requirementId, a.roomId, a.slotId],
              message: `Room ${room.code} double-booked by ${a.courseCode} and ${b.courseCode} (${slotA.label}).`,
              explanation: formatRuleExplanation(def.explanationTemplate, {
                roomCode: room.code,
                slotLabel: slotA.label,
              }),
            });
          }
        }
      }
      return findings;
    },

    TCH_FACULTY_OVERLAP: (data, _rule, def) => {
      const findings: RuleFindingDraft[] = [];
      const sorted = [...data.output.assignments].sort(
        (a, b) =>
          a.facultyId.localeCompare(b.facultyId) || a.assignmentId.localeCompare(b.assignmentId)
      );
      for (let i = 0; i < sorted.length; i += 1) {
        const a = sorted[i];
        if (!a) {
          continue;
        }
        const faculty = data.model.facultyById.get(a.facultyId);
        const slotA = data.model.slotById.get(a.slotId);
        if (!faculty || !slotA) {
          continue;
        }
        for (let j = i + 1; j < sorted.length; j += 1) {
          const b = sorted[j];
          if (!b || a.facultyId !== b.facultyId) {
            continue;
          }
          const slotB = data.model.slotById.get(b.slotId);
          if (slotB && doTimeSlotsOverlap(slotA, slotB)) {
            findings.push({
              ruleCode: def.code,
              entityRefs: [a.facultyId, a.requirementId, b.requirementId, a.slotId],
              message: `Faculty ${faculty.facultyCode} double-booked during ${slotA.label}.`,
              explanation: formatRuleExplanation(def.explanationTemplate, {
                facultyCode: faculty.facultyCode,
                slotLabel: slotA.label,
              }),
            });
          }
        }
      }
      return findings;
    },

    TCH_CLASS_GROUP_OVERLAP: (data, _rule, def) => {
      const findings: RuleFindingDraft[] = [];
      const sorted = [...data.output.assignments].sort(
        (a, b) =>
          a.classGroup.localeCompare(b.classGroup) || a.assignmentId.localeCompare(b.assignmentId)
      );
      for (let i = 0; i < sorted.length; i += 1) {
        const a = sorted[i];
        if (!a) {
          continue;
        }
        const slotA = data.model.slotById.get(a.slotId);
        if (!slotA) {
          continue;
        }
        for (let j = i + 1; j < sorted.length; j += 1) {
          const b = sorted[j];
          if (!b || a.classGroup !== b.classGroup) {
            continue;
          }
          const slotB = data.model.slotById.get(b.slotId);
          if (slotB && doTimeSlotsOverlap(slotA, slotB)) {
            findings.push({
              ruleCode: def.code,
              entityRefs: [a.requirementId, b.requirementId, a.slotId],
              message: `Class group ${a.classGroup} double-booked during ${slotA.label}.`,
              explanation: formatRuleExplanation(def.explanationTemplate, {
                classGroup: a.classGroup,
                slotLabel: slotA.label,
              }),
            });
          }
        }
      }
      return findings;
    },

    TCH_FACULTY_UNAVAILABLE: (data, _rule, def) => {
      const findings: RuleFindingDraft[] = [];
      for (const assign of data.output.assignments) {
        const faculty = data.model.facultyById.get(assign.facultyId);
        const slot = data.model.slotById.get(assign.slotId);
        const allowed = data.model.availableSlotIdsByFacultyId.get(assign.facultyId);
        if (!faculty || !slot || !allowed) {
          continue;
        }
        if (!allowed.has(slot.id)) {
          findings.push({
            ruleCode: def.code,
            entityRefs: [faculty.id, assign.requirementId, slot.id],
            message: `Faculty ${faculty.facultyCode} scheduled in unavailable slot ${slot.label}.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              facultyCode: faculty.facultyCode,
              slotLabel: slot.label,
            }),
          });
        }
      }
      return findings;
    },

    TCH_MAX_WEEKLY_HOURS: (data, _rule, def) => {
      const countByFaculty = new Map<Uuid, number>();
      for (const assign of data.output.assignments) {
        countByFaculty.set(assign.facultyId, (countByFaculty.get(assign.facultyId) ?? 0) + 1);
      }

      const findings: RuleFindingDraft[] = [];
      for (const faculty of data.model.faculty) {
        const hours = countByFaculty.get(faculty.id) ?? 0;
        if (hours > faculty.maxWeeklyHours) {
          findings.push({
            ruleCode: def.code,
            entityRefs: [faculty.id],
            message: `Faculty ${faculty.facultyCode} has ${hours}h > max ${faculty.maxWeeklyHours}h.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              facultyCode: faculty.facultyCode,
              hours,
              maxHours: faculty.maxWeeklyHours,
            }),
          });
        }
      }
      return findings;
    },

    TCH_MIN_WEEKLY_HOURS: (data, _rule, def) => {
      const countByFaculty = new Map<Uuid, number>();
      for (const assign of data.output.assignments) {
        countByFaculty.set(assign.facultyId, (countByFaculty.get(assign.facultyId) ?? 0) + 1);
      }

      const findings: RuleFindingDraft[] = [];
      for (const faculty of data.model.faculty) {
        const hours = countByFaculty.get(faculty.id) ?? 0;
        if (hours < faculty.minWeeklyHours) {
          findings.push({
            ruleCode: def.code,
            entityRefs: [faculty.id],
            message: `Faculty ${faculty.facultyCode} has ${hours}h < min ${faculty.minWeeklyHours}h.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              facultyCode: faculty.facultyCode,
              hours,
              minHours: faculty.minWeeklyHours,
            }),
          });
        }
      }
      return findings;
    },

    TCH_MAX_CONSECUTIVE_HOURS: (data, _rule, def) => {
      const findings: RuleFindingDraft[] = [];
      for (const faculty of data.model.faculty) {
        const slotsByDay = new Map<DayOfWeek, TimeSlot[]>();
        for (const assign of data.output.assignments) {
          if (assign.facultyId !== faculty.id) {
            continue;
          }
          const slot = data.model.slotById.get(assign.slotId);
          if (!slot) {
            continue;
          }
          const list = slotsByDay.get(slot.day) ?? [];
          list.push(slot);
          slotsByDay.set(slot.day, list);
        }

        for (const [day, daySlots] of slotsByDay.entries()) {
          const run = countConsecutiveSlotRun(daySlots);
          if (run > faculty.maxConsecutiveHours) {
            findings.push({
              ruleCode: def.code,
              entityRefs: [faculty.id, ...daySlots.map((s) => s.id)],
              message: `Faculty ${faculty.facultyCode} has ${run} consecutive hours on ${day} (limit ${faculty.maxConsecutiveHours}).`,
              explanation: formatRuleExplanation(def.explanationTemplate, {
                facultyCode: faculty.facultyCode,
                consecutiveHours: run,
                day,
                limit: faculty.maxConsecutiveHours,
              }),
            });
          }
        }
      }
      return findings;
    },

    TCH_REQUIREMENT_UNSCHEDULED: (data, _rule, def) => {
      const scheduledByReq = new Map<Uuid, number>();
      for (const assign of data.output.assignments) {
        scheduledByReq.set(
          assign.requirementId,
          (scheduledByReq.get(assign.requirementId) ?? 0) + 1
        );
      }

      const findings: RuleFindingDraft[] = [];
      for (const req of data.model.requirements) {
        const scheduled = scheduledByReq.get(req.id) ?? 0;
        if (scheduled < req.sessionsPerWeek) {
          findings.push({
            ruleCode: def.code,
            entityRefs: [req.id, req.facultyId],
            message: `Requirement ${req.courseCode} (${req.classGroup}) scheduled ${scheduled}/${req.sessionsPerWeek} sessions.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              courseCode: req.courseCode,
              classGroup: req.classGroup,
              scheduled,
              required: req.sessionsPerWeek,
            }),
          });
        }
      }
      return findings;
    },

    TCH_MINIMIZE_IDLE_GAPS: (data, _rule, def) => {
      const findings: RuleFindingDraft[] = [];
      for (const faculty of data.model.faculty) {
        const slotsByDay = new Map<DayOfWeek, TimeSlot[]>();
        for (const assign of data.output.assignments) {
          if (assign.facultyId !== faculty.id) {
            continue;
          }
          const slot = data.model.slotById.get(assign.slotId);
          if (!slot) {
            continue;
          }
          const list = slotsByDay.get(slot.day) ?? [];
          list.push(slot);
          slotsByDay.set(slot.day, list);
        }

        for (const [day, daySlots] of slotsByDay.entries()) {
          const gapCount = countIdleGapsInDay(daySlots);
          if (gapCount > 0) {
            findings.push({
              ruleCode: def.code,
              entityRefs: [faculty.id],
              message: `Faculty ${faculty.facultyCode} has ${gapCount} idle gap(s) on ${day}.`,
              explanation: formatRuleExplanation(def.explanationTemplate, {
                facultyCode: faculty.facultyCode,
                gapCount,
                day,
              }),
            });
          }
        }
      }
      return findings;
    },

    TCH_BALANCED_WORKLOAD: (data, _rule, def) => {
      const findings: RuleFindingDraft[] = [];
      for (const faculty of data.model.faculty) {
        const countsByDay = new Map<DayOfWeek, number>();
        let total = 0;
        for (const assign of data.output.assignments) {
          if (assign.facultyId !== faculty.id) {
            continue;
          }
          const slot = data.model.slotById.get(assign.slotId);
          if (!slot) {
            continue;
          }
          countsByDay.set(slot.day, (countsByDay.get(slot.day) ?? 0) + 1);
          total += 1;
        }
        if (countsByDay.size < 2) {
          continue;
        }
        const avg = Math.round((total / countsByDay.size) * 10) / 10;
        for (const [day, dayHours] of countsByDay.entries()) {
          if (dayHours > Math.ceil(avg) + 1) {
            findings.push({
              ruleCode: def.code,
              entityRefs: [faculty.id],
              message: `Faculty ${faculty.facultyCode} teaches ${dayHours}h on ${day} (avg ${avg}h).`,
              explanation: formatRuleExplanation(def.explanationTemplate, {
                facultyCode: faculty.facultyCode,
                dayHours,
                day,
                average: avg,
              }),
            });
          }
        }
      }
      return findings;
    },
  };
}

export function validateTeacherSchedule(params: ValidateTeacherScheduleInput): RuleEngineOutcome {
  const model = buildTeacherScheduleModel(params.input);

  return evaluateRules<TeacherValidationData>(
    {
      workspaceId: params.workspaceId,
      versionNumber: params.versionNumber,
      workflowKind: "teacher-schedule",
      rules: params.constraints ?? [],
      data: {
        model,
        input: params.input,
        output: params.output,
      },
      validatedAt: params.validatedAt,
    },
    buildTeacherEvaluators()
  );
}

/* -------------------------------------------------------------------------- */
/* Generator                                                                  */
/* -------------------------------------------------------------------------- */

function orderRequirementsMostConstrainedFirst(
  requirements: readonly TeachingRequirement[],
  model: TeacherScheduleModel
): readonly TeachingRequirement[] {
  return [...requirements].sort((a, b) => {
    const compatA = model.compatibleRoomIdsByRequirementId.get(a.id)?.length ?? 0;
    const compatB = model.compatibleRoomIdsByRequirementId.get(b.id)?.length ?? 0;
    if (compatA !== compatB) {
      return compatA - compatB;
    }
    const availA = model.availableSlotIdsByFacultyId.get(a.facultyId)?.size ?? 0;
    const availB = model.availableSlotIdsByFacultyId.get(b.facultyId)?.size ?? 0;
    if (availA !== availB) {
      return availA - availB;
    }
    return (
      a.courseCode.localeCompare(b.courseCode) ||
      a.classGroup.localeCompare(b.classGroup) ||
      a.id.localeCompare(b.id)
    );
  });
}

function toTeacherAllocationAssignments(
  workspaceId: Uuid,
  versionNumber: number,
  assignments: readonly TeachingAssignment[]
): readonly AllocationAssignment[] {
  return assignments.map((a, index) => ({
    id: a.assignmentId,
    workspaceId,
    versionNumber,
    entityType: "teaching_requirement",
    entityId: a.requirementId,
    resourceId: a.roomId,
    slotId: a.slotId,
    position: { orderIndex: index },
    isLocked: a.isLocked,
    metadata: {
      facultyId: a.facultyId,
      courseCode: a.courseCode,
      classGroup: a.classGroup,
    },
  }));
}

export function generateTeacherSchedule(
  options: GenerateTeacherScheduleOptions
): GenerateTeacherScheduleResult {
  const maxIterations = Math.max(1, options.maxIterations ?? 10000);
  const constraints = options.constraints ?? [];
  const model = buildTeacherScheduleModel(options.input);

  const assignments: TeachingAssignment[] = [];
  const scheduledCountByReq = new Map<Uuid, number>();
  const facultyHourCount = new Map<Uuid, number>();
  const facultyDaySlots = new Map<string, TimeSlot[]>();

  function getFacultyDayKey(facultyId: Uuid, day: DayOfWeek): string {
    return `${facultyId}::${day}`;
  }

  // 1. Seed locked assignments first.
  const sortedLocked = [...(options.lockedAssignments ?? [])].sort(
    (a, b) =>
      a.courseCode.localeCompare(b.courseCode) || a.assignmentId.localeCompare(b.assignmentId)
  );
  for (const locked of sortedLocked) {
    assignments.push({ ...locked, isLocked: true });
    scheduledCountByReq.set(
      locked.requirementId,
      (scheduledCountByReq.get(locked.requirementId) ?? 0) + 1
    );
    facultyHourCount.set(locked.facultyId, (facultyHourCount.get(locked.facultyId) ?? 0) + 1);
    const slot = model.slotById.get(locked.slotId);
    if (slot) {
      const key = getFacultyDayKey(locked.facultyId, slot.day);
      const list = facultyDaySlots.get(key) ?? [];
      list.push(slot);
      facultyDaySlots.set(key, list);
    }
  }

  function canPlaceSession(req: TeachingRequirement, roomId: Uuid, slot: TimeSlot): boolean {
    const faculty = model.facultyById.get(req.facultyId);
    if (!faculty) {
      return false;
    }
    const allowedSlots = model.availableSlotIdsByFacultyId.get(req.facultyId);
    if (!allowedSlots || !allowedSlots.has(slot.id)) {
      return false;
    }
    const currentHours = facultyHourCount.get(req.facultyId) ?? 0;
    if (currentHours + 1 > faculty.maxWeeklyHours) {
      return false;
    }

    const dayKey = getFacultyDayKey(req.facultyId, slot.day);
    const existingDaySlots = facultyDaySlots.get(dayKey) ?? [];
    if (countConsecutiveSlotRun([...existingDaySlots, slot]) > faculty.maxConsecutiveHours) {
      return false;
    }

    for (const existing of assignments) {
      const existingSlot = model.slotById.get(existing.slotId);
      if (!existingSlot || !doTimeSlotsOverlap(slot, existingSlot)) {
        continue;
      }
      if (existing.roomId === roomId) {
        return false;
      }
      if (existing.facultyId === req.facultyId) {
        return false;
      }
      if (existing.classGroup === req.classGroup) {
        return false;
      }
    }

    return true;
  }

  // 2. Bounded MRV session placement loop.
  const orderedReqs = orderRequirementsMostConstrainedFirst(model.requirements, model);
  const unscheduledRequirementIds = new Set<Uuid>();
  let iterations = 0;
  let timedOut = false;

  for (const req of orderedReqs) {
    const alreadyScheduled = scheduledCountByReq.get(req.id) ?? 0;
    const remainingSessions = Math.max(0, req.sessionsPerWeek - alreadyScheduled);
    const compatRooms = model.compatibleRoomIdsByRequirementId.get(req.id) ?? [];

    for (let sessionIdx = 0; sessionIdx < remainingSessions; sessionIdx += 1) {
      if (timedOut) {
        unscheduledRequirementIds.add(req.id);
        continue;
      }

      let bestCandidate: { roomId: Uuid; slot: TimeSlot; score: number } | undefined;

      for (const slot of model.timeSlots) {
        for (const roomId of compatRooms) {
          iterations += 1;
          if (iterations > maxIterations) {
            timedOut = true;
            break;
          }

          if (!canPlaceSession(req, roomId, slot)) {
            continue;
          }

          const room = model.roomById.get(roomId);
          if (!room) {
            continue;
          }

          const dayKey = getFacultyDayKey(req.facultyId, slot.day);
          const daySlots = facultyDaySlots.get(dayKey) ?? [];
          const gaps = countIdleGapsInDay([...daySlots, slot]);
          const dayLoad = daySlots.length;
          const slack = room.capacity - req.classSize;

          const score = gaps * 500 + dayLoad * 100 + slack;
          if (!bestCandidate || score < bestCandidate.score) {
            bestCandidate = { roomId, slot, score };
          }
        }
        if (timedOut) {
          break;
        }
      }

      if (bestCandidate) {
        const assignmentId = deterministicUuid(
          "teacher-assignment",
          `${options.workspaceId}:${options.versionNumber}:${req.id}:${alreadyScheduled + sessionIdx + 1}`
        );
        assignments.push({
          assignmentId,
          requirementId: req.id,
          facultyId: req.facultyId,
          courseCode: req.courseCode,
          classGroup: req.classGroup,
          roomId: bestCandidate.roomId,
          slotId: bestCandidate.slot.id,
          isLocked: false,
        });
        scheduledCountByReq.set(req.id, (scheduledCountByReq.get(req.id) ?? 0) + 1);
        facultyHourCount.set(req.facultyId, (facultyHourCount.get(req.facultyId) ?? 0) + 1);
        const dayKey = getFacultyDayKey(req.facultyId, bestCandidate.slot.day);
        const list = facultyDaySlots.get(dayKey) ?? [];
        list.push(bestCandidate.slot);
        facultyDaySlots.set(dayKey, list);
      } else {
        unscheduledRequirementIds.add(req.id);
      }
    }
  }

  assignments.sort(
    (a, b) =>
      a.courseCode.localeCompare(b.courseCode) ||
      a.classGroup.localeCompare(b.classGroup) ||
      a.assignmentId.localeCompare(b.assignmentId)
  );
  const unscheduledList = [...unscheduledRequirementIds].sort();

  const output: TeacherScheduleOutputPayload = {
    workflowKind: "teacher-schedule",
    assignments,
    unscheduledRequirementIds: unscheduledList,
    generatedAt: options.generatedAt,
  };

  // 3. Independent validation pass.
  const validation = validateTeacherSchedule({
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
  } else if (!validation.isValid || unscheduledList.length > 0) {
    status = "infeasible";
  }

  const explanations: string[] = [
    `Generated with bounded deterministic heuristic (${TEACHER_GENERATOR_ALGORITHM}); global optimality is not guaranteed.`,
    `Scheduled ${assignments.length} session(s) across ${model.requirements.length} requirement(s).`,
  ];
  if (sortedLocked.length > 0) {
    explanations.push(`Preserved ${sortedLocked.length} locked teaching assignment(s).`);
  }
  if (unscheduledList.length > 0) {
    explanations.push(
      `${unscheduledList.length} teaching requirement(s) could not be fully scheduled under availability, workload, or room rules.`
    );
  }

  const constraintSetHash = computeConstraintSetHash(constraints);
  const scheduleId = deterministicUuid(
    "teacher-schedule",
    `${options.workspaceId}:${options.versionNumber}:${constraintSetHash}:${status}`
  );

  const schedule: GeneratedSchedule<"teacher-schedule"> = {
    id: scheduleId,
    workspaceId: options.workspaceId,
    versionNumber: options.versionNumber,
    workflowKind: "teacher-schedule",
    status,
    output,
    assignments: toTeacherAllocationAssignments(
      options.workspaceId,
      options.versionNumber,
      assignments
    ),
    hardConstraintsPassed: validation.isValid,
    softScore: validation.softScore,
    explanations,
    metadata: {
      solverVersion: SOLVER_VERSION,
      algorithm: TEACHER_GENERATOR_ALGORITHM,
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
