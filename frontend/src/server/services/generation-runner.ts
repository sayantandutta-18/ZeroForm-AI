/**
 * Bounded deterministic generation runner across all four ZeroForm AI workflows (CP-38).
 * Enforces both iteration caps (`maxIterations`) and wall-clock budgets (`timeoutMs`)
 * and validates outputs deterministically via CP-37 evaluators.
 */

import type {
  AllocationAssignment,
  ConstraintRule,
  GeneratedSchedule,
  InputDataset,
  SolverRunStatus,
  StudentArrangementInputPayload,
  StudentArrangementOutputPayload,
  StudentRosterEntry,
  StudentTeamPod,
  TeacherScheduleInputPayload,
  TeacherScheduleOutputPayload,
  TeachingAssignment,
  TimeSlot,
  Uuid,
  ValidationReport,
  Workspace,
} from "@/types";
import {
  SOLVER_VERSION,
  buildStudentArrangementModel,
  canRoomHost,
  computeConstraintSetHash,
  countConsecutiveSlotRun,
  deterministicUuid,
  doTimeSlotsOverlap,
  generateCbcsSchedule,
  generateExamSeating,
  getNormalizedStudentSkills,
  isSlotInAvailabilityWindows,
  normalizeResourceKey,
  sortRoomsDeterministically,
  sortTimeSlotsDeterministically,
} from "../solver/index.ts";
import { ServiceError } from "./service.types.ts";
import {
  validateStudentArrangementAll,
  validateTeacherScheduleAll,
} from "./validation-evaluators.ts";

export interface BoundedGenerationInput {
  workspace: Workspace;
  versionNumber: number;
  dataset: InputDataset | null;
  constraints: readonly ConstraintRule[];
  previousSchedule?: GeneratedSchedule | null;
  preserveLockedAssignments: boolean;
  maxIterations: number;
  timeoutMs: number;
  actorId: Uuid;
}

function emptyOutputFor(kind: Workspace["workflowKind"]): GeneratedSchedule["output"] {
  switch (kind) {
    case "course-planner":
      return { workflowKind: kind, totalCreditsPlanned: 0, placements: [], unplacedCourseIds: [] };
    case "student-arrangement":
      return { workflowKind: kind, teams: [], unassignedStudentIds: [] };
    case "exam-seating":
      return { workflowKind: kind, allocations: [], unseatedCandidateIds: [] };
    case "teacher-schedule":
      return { workflowKind: kind, assignments: [], unscheduledRequirementIds: [] };
  }
}

export function buildTimedOutFallbackSchedule(
  input: BoundedGenerationInput,
  elapsedMs: number
): GeneratedSchedule {
  const previousOutput =
    input.preserveLockedAssignments &&
    input.previousSchedule?.workflowKind === input.workspace.workflowKind
      ? input.previousSchedule.output
      : emptyOutputFor(input.workspace.workflowKind);

  return {
    id: deterministicUuid(
      "timeout-schedule",
      `${input.workspace.id}:${input.versionNumber}:${input.timeoutMs}`
    ),
    workspaceId: input.workspace.id,
    versionNumber: input.versionNumber,
    workflowKind: input.workspace.workflowKind,
    status: "timed_out",
    output: previousOutput,
    assignments: [],
    hardConstraintsPassed: false,
    softScore: 0,
    explanations: [
      `Generation exceeded the bounded ${input.timeoutMs}ms runtime budget and halted safely without partial corruption.`,
    ],
    metadata: {
      solverVersion: SOLVER_VERSION,
      algorithm: "bounded-runtime-guard",
      durationMs: Math.max(1, elapsedMs),
      iterations: input.maxIterations,
      timedOut: true,
      constraintSetHash: computeConstraintSetHash(input.constraints),
      aiAssisted: false,
      generatedBy: input.actorId,
      generatedAt: new Date().toISOString(),
    },
  };
}

function generateStudentArrangementBounded(
  input: BoundedGenerationInput,
  payload: StudentArrangementInputPayload,
  startedAtMs: number
): { schedule: GeneratedSchedule<"student-arrangement">; validationReport: ValidationReport } {
  const model = buildStudentArrangementModel(payload);
  const teams: StudentTeamPod[] = [];
  const assignedIds = new Set<Uuid>();
  const deadlineMs = startedAtMs + input.timeoutMs;
  let iterations = 0;
  let timedOut = false;

  if (
    input.preserveLockedAssignments &&
    input.previousSchedule?.output.workflowKind === "student-arrangement"
  ) {
    for (const prevTeam of input.previousSchedule.output.teams) {
      if (!prevTeam.isLocked) continue;
      const validMembers = prevTeam.memberStudentIds.filter(
        (id) => model.studentById.has(id) && !assignedIds.has(id)
      );
      if (validMembers.length === 0) continue;
      for (const id of validMembers) assignedIds.add(id);
      teams.push({ ...prevTeam, memberStudentIds: validMembers, isLocked: true });
    }
  }

  const remaining = model.eligibleStudents.filter((s) => !assignedIds.has(s.id));
  const pool = [...remaining].sort((a, b) => {
    const aReq = getNormalizedStudentSkills(a).filter((sk) =>
      model.requiredSkillsNormalized.includes(sk)
    ).length;
    const bReq = getNormalizedStudentSkills(b).filter((sk) =>
      model.requiredSkillsNormalized.includes(sk)
    ).length;
    return bReq - aReq || a.studentNumber.localeCompare(b.studentNumber);
  });

  const openSlotsNeeded = Math.max(0, model.targetTeamCount - teams.length);
  const activeBuckets: StudentRosterEntry[][] = Array.from(
    { length: Math.max(openSlotsNeeded, pool.length > 0 ? 1 : 0) },
    () => []
  );

  // Round-robin seeded by required skills first, then cohort diversity
  for (const student of pool) {
    iterations += 1;
    if (iterations > input.maxIterations || Date.now() >= deadlineMs) {
      timedOut = true;
      break;
    }

    const studentSkills = new Set(getNormalizedStudentSkills(student));
    let chosenIdx = -1;
    let bestScore = -1;

    for (let idx = 0; idx < activeBuckets.length; idx += 1) {
      const bucket = activeBuckets[idx]!;
      if (bucket.length >= payload.policy.maxSize) continue;

      const covered = new Set<string>();
      const cohorts = new Set<string>();
      for (const m of bucket) {
        cohorts.add(m.cohort.trim());
        for (const sk of getNormalizedStudentSkills(m)) covered.add(sk);
      }

      let missingCoveredByStudent = 0;
      for (const reqSkill of model.requiredSkillsNormalized) {
        if (!covered.has(reqSkill) && studentSkills.has(reqSkill)) {
          missingCoveredByStudent += 1;
        }
      }

      const cohortBonus = !cohorts.has(student.cohort.trim()) ? 2 : 0;
      const fillBonus = payload.policy.maxSize - bucket.length;
      const score = missingCoveredByStudent * 100 + cohortBonus + fillBonus;
      if (score > bestScore) {
        bestScore = score;
        chosenIdx = idx;
      }
    }

    if (chosenIdx < 0 && payload.policy.allowRemainderTeam) {
      activeBuckets.push([]);
      chosenIdx = activeBuckets.length - 1;
    }

    if (chosenIdx >= 0) {
      activeBuckets[chosenIdx]!.push(student);
      assignedIds.add(student.id);
    }
  }

  activeBuckets.forEach((bucket, index) => {
    if (bucket.length === 0) return;
    const coveredSet = new Set<string>();
    for (const st of bucket) {
      for (const sk of getNormalizedStudentSkills(st)) coveredSet.add(sk);
    }
    const coveredSkills = [...coveredSet].sort();
    const missingSkills = model.requiredSkillsNormalized.filter((sk) => !coveredSet.has(sk));
    teams.push({
      teamId: deterministicUuid(
        "student-team",
        `${input.workspace.id}:${input.versionNumber}:${teams.length + index + 1}`
      ),
      teamLabel: `Pod ${teams.length + 1}`,
      memberStudentIds: bucket.map((s) => s.id),
      coveredSkills,
      missingSkills,
      isLocked: false,
    });
  });

  const unassignedStudentIds = model.eligibleStudents
    .filter((s) => !assignedIds.has(s.id))
    .map((s) => s.id);

  const output: StudentArrangementOutputPayload = {
    workflowKind: "student-arrangement",
    teams,
    unassignedStudentIds,
  };

  const generatedAt = new Date().toISOString();
  const validation = validateStudentArrangementAll({
    workspaceId: input.workspace.id,
    versionNumber: input.versionNumber,
    input: payload,
    output,
    constraints: input.constraints,
    validatedAt: generatedAt,
  });

  let status: SolverRunStatus = "completed";
  if (timedOut) {
    status = "timed_out";
  } else if (!validation.isValid || unassignedStudentIds.length > 0) {
    status = "infeasible";
  }

  const assignments: AllocationAssignment[] = [];
  for (const team of teams) {
    team.memberStudentIds.forEach((studentId, orderIndex) => {
      assignments.push({
        id: deterministicUuid(
          "student-assign",
          `${input.workspace.id}:${input.versionNumber}:${team.teamId}:${studentId}`
        ),
        workspaceId: input.workspace.id,
        versionNumber: input.versionNumber,
        entityType: "student",
        entityId: studentId,
        resourceId: team.teamId,
        slotId: null,
        position: { orderIndex },
        isLocked: team.isLocked,
        metadata: { teamLabel: team.teamLabel },
      });
    });
  }

  const explanations = [
    `Generated ${teams.length} team pod(s) preserving student privacy (no demographic inference).`,
    ...(timedOut
      ? [
          `Bounded execution stopped at ${Math.min(iterations, input.maxIterations)} iterations / ${input.timeoutMs}ms.`,
        ]
      : []),
    ...(!validation.isValid
      ? [`Validation detected ${validation.hardViolationCount} hard violation(s).`]
      : []),
  ];

  const schedule: GeneratedSchedule<"student-arrangement"> = {
    id: deterministicUuid(
      "student-schedule",
      `${input.workspace.id}:${input.versionNumber}:${status}`
    ),
    workspaceId: input.workspace.id,
    versionNumber: input.versionNumber,
    workflowKind: "student-arrangement",
    status,
    output,
    assignments,
    hardConstraintsPassed: validation.isValid,
    softScore: validation.softScore,
    explanations,
    metadata: {
      solverVersion: SOLVER_VERSION,
      algorithm: "student-bounded-skill-cohort-v1",
      durationMs: Math.max(1, Date.now() - startedAtMs),
      iterations: Math.min(iterations, input.maxIterations),
      timedOut,
      constraintSetHash: validation.constraintSetHash,
      aiAssisted: false,
      generatedBy: input.actorId,
      generatedAt,
    },
  };

  return { schedule, validationReport: validation.report };
}

function generateTeacherScheduleBounded(
  input: BoundedGenerationInput,
  payload: TeacherScheduleInputPayload,
  startedAtMs: number
): { schedule: GeneratedSchedule<"teacher-schedule">; validationReport: ValidationReport } {
  const facultyById = new Map(payload.faculty.map((f) => [f.id, f]));
  const slotById = new Map(payload.timeSlots.map((s) => [s.id, s]));
  const sortedRooms = sortRoomsDeterministically(payload.rooms);
  const sortedSlots = sortTimeSlotsDeterministically(payload.timeSlots);
  const deadlineMs = startedAtMs + input.timeoutMs;

  const assignments: TeachingAssignment[] = [];
  const scheduledCountByReq = new Map<Uuid, number>();
  const facultyLoad = new Map<Uuid, number>();
  const deadlineCheck = () => Date.now() >= deadlineMs;

  if (
    input.preserveLockedAssignments &&
    input.previousSchedule?.output.workflowKind === "teacher-schedule"
  ) {
    for (const prev of input.previousSchedule.output.assignments) {
      if (!prev.isLocked) continue;
      assignments.push({ ...prev, isLocked: true });
      scheduledCountByReq.set(
        prev.requirementId,
        (scheduledCountByReq.get(prev.requirementId) ?? 0) + 1
      );
      facultyLoad.set(prev.facultyId, (facultyLoad.get(prev.facultyId) ?? 0) + 1);
    }
  }

  let iterations = 0;
  let timedOut = false;
  const unscheduledRequirementIds: Uuid[] = [];

  const canAssign = (
    facultyId: Uuid,
    classGroup: string,
    roomId: Uuid,
    slot: TimeSlot
  ): boolean => {
    const fac = facultyById.get(facultyId);
    if (!fac) return false;
    if (!isSlotInAvailabilityWindows(slot, fac.availableWindows)) return false;
    if ((facultyLoad.get(facultyId) ?? 0) >= fac.maxWeeklyHours) return false;

    const groupKey = normalizeResourceKey(classGroup);
    const facDaySlots: TimeSlot[] = [slot];

    for (const existing of assignments) {
      const existingSlot = slotById.get(existing.slotId);
      if (!existingSlot) continue;
      if (existing.facultyId === facultyId && existingSlot.day === slot.day) {
        facDaySlots.push(existingSlot);
      }
      if (existing.slotId === slot.id || doTimeSlotsOverlap(slot, existingSlot)) {
        if (existing.roomId === roomId) return false;
        if (existing.facultyId === facultyId) return false;
        if (normalizeResourceKey(existing.classGroup) === groupKey) return false;
      }
    }

    return countConsecutiveSlotRun(facDaySlots) <= fac.maxConsecutiveHours;
  };

  for (const req of payload.requirements) {
    let needed = req.sessionsPerWeek - (scheduledCountByReq.get(req.id) ?? 0);
    const compatibleRooms = sortedRooms.filter(
      (r) => canRoomHost(r, req.classSize, req.requiredCapabilities).compatible
    );

    while (needed > 0 && !timedOut) {
      let placedThisSession = false;
      for (const slot of sortedSlots) {
        if (timedOut || placedThisSession) break;
        for (const room of compatibleRooms) {
          iterations += 1;
          if (iterations > input.maxIterations || deadlineCheck()) {
            timedOut = true;
            break;
          }
          if (!canAssign(req.facultyId, req.classGroup, room.id, slot)) {
            continue;
          }
          const sessionIndex = (scheduledCountByReq.get(req.id) ?? 0) + 1;
          assignments.push({
            assignmentId: deterministicUuid(
              "teaching-assign",
              `${input.workspace.id}:${input.versionNumber}:${req.id}:${sessionIndex}`
            ),
            requirementId: req.id,
            facultyId: req.facultyId,
            courseCode: req.courseCode,
            classGroup: req.classGroup,
            roomId: room.id,
            slotId: slot.id,
            isLocked: false,
          });
          scheduledCountByReq.set(req.id, sessionIndex);
          facultyLoad.set(req.facultyId, (facultyLoad.get(req.facultyId) ?? 0) + 1);
          needed -= 1;
          placedThisSession = true;
          break;
        }
      }
      if (!placedThisSession) {
        break;
      }
    }

    if (needed > 0) {
      unscheduledRequirementIds.push(req.id);
    }
  }

  const output: TeacherScheduleOutputPayload = {
    workflowKind: "teacher-schedule",
    assignments,
    unscheduledRequirementIds,
  };

  const generatedAt = new Date().toISOString();
  const validation = validateTeacherScheduleAll({
    workspaceId: input.workspace.id,
    versionNumber: input.versionNumber,
    input: payload,
    output,
    constraints: input.constraints,
    validatedAt: generatedAt,
  });

  let status: SolverRunStatus = "completed";
  if (timedOut) {
    status = "timed_out";
  } else if (!validation.isValid || unscheduledRequirementIds.length > 0) {
    status = "infeasible";
  }

  const allocs: AllocationAssignment[] = assignments.map((a, index) => ({
    id: a.assignmentId,
    workspaceId: input.workspace.id,
    versionNumber: input.versionNumber,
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

  const schedule: GeneratedSchedule<"teacher-schedule"> = {
    id: deterministicUuid(
      "teacher-schedule",
      `${input.workspace.id}:${input.versionNumber}:${status}`
    ),
    workspaceId: input.workspace.id,
    versionNumber: input.versionNumber,
    workflowKind: "teacher-schedule",
    status,
    output,
    assignments: allocs,
    hardConstraintsPassed: validation.isValid,
    softScore: validation.softScore,
    explanations: [
      `Scheduled ${assignments.length} session(s) across ${payload.requirements.length} requirement(s).`,
      ...(unscheduledRequirementIds.length > 0
        ? [`${unscheduledRequirementIds.length} requirement(s) could not be fully scheduled.`]
        : []),
      ...(timedOut
        ? [
            `Bounded search stopped after ${Math.min(iterations, input.maxIterations)} iterations / ${input.timeoutMs}ms.`,
          ]
        : []),
    ],
    metadata: {
      solverVersion: SOLVER_VERSION,
      algorithm: "teacher-bounded-availability-v1",
      durationMs: Math.max(1, Date.now() - startedAtMs),
      iterations: Math.min(iterations, input.maxIterations),
      timedOut,
      constraintSetHash: validation.constraintSetHash,
      aiAssisted: false,
      generatedBy: input.actorId,
      generatedAt,
    },
  };

  return { schedule, validationReport: validation.report };
}

export function runBoundedGeneration(input: BoundedGenerationInput): {
  schedule: GeneratedSchedule;
  validationReport: ValidationReport;
} {
  if (!input.dataset) {
    throw new ServiceError(
      "VALIDATION_FAILED",
      422,
      "Cannot generate a schedule without a saved input dataset."
    );
  }
  if (input.dataset.payload.workflowKind !== input.workspace.workflowKind) {
    throw new ServiceError(
      "VALIDATION_FAILED",
      422,
      `Dataset workflow "${input.dataset.payload.workflowKind}" does not match workspace "${input.workspace.workflowKind}".`
    );
  }

  const startedAtMs = Date.now();
  const generatedAt = new Date().toISOString();

  switch (input.dataset.payload.workflowKind) {
    case "course-planner": {
      const lockedPlacements =
        input.preserveLockedAssignments &&
        input.previousSchedule?.output.workflowKind === "course-planner"
          ? input.previousSchedule.output.placements.filter((p) => p.isLocked)
          : [];
      const result = generateCbcsSchedule({
        workspaceId: input.workspace.id,
        versionNumber: input.versionNumber,
        input: input.dataset.payload,
        constraints: input.constraints,
        lockedPlacements,
        maxIterations: input.maxIterations,
        generatedBy: input.actorId,
        generatedAt,
      });
      return {
        schedule: {
          ...result.schedule,
          metadata: {
            ...result.schedule.metadata,
            durationMs: Math.max(1, Date.now() - startedAtMs),
          },
        },
        validationReport: result.validation.report,
      };
    }

    case "exam-seating": {
      const lockedAllocations =
        input.preserveLockedAssignments &&
        input.previousSchedule?.output.workflowKind === "exam-seating"
          ? input.previousSchedule.output.allocations.filter((a) => a.isLocked)
          : [];
      const result = generateExamSeating({
        workspaceId: input.workspace.id,
        versionNumber: input.versionNumber,
        input: input.dataset.payload,
        constraints: input.constraints,
        lockedAllocations,
        maxIterations: input.maxIterations,
        generatedBy: input.actorId,
        generatedAt,
      });
      return {
        schedule: {
          ...result.schedule,
          metadata: {
            ...result.schedule.metadata,
            durationMs: Math.max(1, Date.now() - startedAtMs),
          },
        },
        validationReport: result.validation.report,
      };
    }

    case "student-arrangement":
      return generateStudentArrangementBounded(input, input.dataset.payload, startedAtMs);

    case "teacher-schedule":
      return generateTeacherScheduleBounded(input, input.dataset.payload, startedAtMs);
  }
}
