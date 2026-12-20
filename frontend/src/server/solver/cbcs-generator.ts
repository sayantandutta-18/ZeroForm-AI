/**
 * Bounded deterministic heuristic generator for the CBCS Course Planner (CP-55).
 *
 * Uses Most-Constrained-First (MRV) ordering with best-fit room selection and
 * balanced day-spread scoring. Preserves locked assignments, enforces hard
 * constraints, independently re-validates with CP-54 (`validateCbcsSchedule`),
 * and reports explicit unsatisfied constraints when infeasible.
 *
 * Note: Bounded heuristic generation does NOT claim global mathematical optimality.
 * Pure module: same inputs always produce byte-for-byte identical outputs.
 */

import type {
  AllocationAssignment,
  ConstraintRule,
  CourseCatalogItem,
  CoursePlacement,
  CoursePlannerInputPayload,
  CoursePlannerOutputPayload,
  DayOfWeek,
  GeneratedSchedule,
  IsoTimestamp,
  SolverRunStatus,
  TimeSlot,
  Uuid,
} from "@/types";
import {
  buildCbcsPlannerModel,
  computePlannedCredits,
  type CbcsExtendedContext,
} from "./cbcs-model.ts";
import { validateCbcsSchedule } from "./cbcs-validator.ts";
import {
  SOLVER_VERSION,
  computeConstraintSetHash,
  deterministicUuid,
  type RuleEngineOutcome,
} from "./constraints.ts";
import { doTimeSlotsOverlap } from "./time-resources.ts";

export const CBCS_GENERATOR_ALGORITHM = "cbcs-mrv-best-fit-v1" as const;

export interface GenerateCbcsScheduleOptions {
  readonly workspaceId: Uuid;
  readonly versionNumber: number;
  readonly input: CoursePlannerInputPayload;
  readonly constraints?: readonly ConstraintRule[];
  readonly context?: CbcsExtendedContext;
  readonly lockedPlacements?: readonly CoursePlacement[];
  readonly maxIterations?: number;
  readonly generatedBy: Uuid;
  readonly generatedAt: IsoTimestamp;
}

export interface GenerateCbcsScheduleResult {
  readonly schedule: GeneratedSchedule<"course-planner">;
  readonly validation: RuleEngineOutcome;
}

function orderCoursesMostConstrainedFirst(
  courses: readonly CourseCatalogItem[],
  compatibleRoomsMap: ReadonlyMap<Uuid, readonly Uuid[]>
): readonly CourseCatalogItem[] {
  return [...courses].sort((a, b) => {
    const compatA = compatibleRoomsMap.get(a.id)?.length ?? 0;
    const compatB = compatibleRoomsMap.get(b.id)?.length ?? 0;
    if (compatA !== compatB) {
      return compatA - compatB;
    }
    if (a.expectedEnrollment !== b.expectedEnrollment) {
      return b.expectedEnrollment - a.expectedEnrollment;
    }
    if (a.credits !== b.credits) {
      return b.credits - a.credits;
    }
    return a.code.localeCompare(b.code) || a.id.localeCompare(b.id);
  });
}

function toAllocationAssignments(
  workspaceId: Uuid,
  versionNumber: number,
  placements: readonly CoursePlacement[]
): readonly AllocationAssignment[] {
  return placements.map((p, index) => ({
    id: p.assignmentId,
    workspaceId,
    versionNumber,
    entityType: "course",
    entityId: p.courseId,
    resourceId: p.roomId,
    slotId: p.slotId,
    position: { orderIndex: index },
    isLocked: p.isLocked,
    metadata: {
      courseCode: p.courseCode,
      section: p.section,
      enrolledCount: p.enrolledCount,
    },
  }));
}

/**
 * Deterministically generates a CBCS course schedule using a bounded MRV heuristic,
 * preserving any locked placements and independently validating the final output.
 */
export function generateCbcsSchedule(
  options: GenerateCbcsScheduleOptions
): GenerateCbcsScheduleResult {
  const maxIterations = Math.max(1, options.maxIterations ?? 10000);
  const context = options.context ?? {};
  const constraints = options.constraints ?? [];
  const model = buildCbcsPlannerModel(options.input, context);

  const placements: CoursePlacement[] = [];
  const placedCourseIds = new Set<Uuid>();
  const dayUsage = new Map<DayOfWeek, number>();
  const unplacedCourseIds: Uuid[] = [];

  // 1. Seed locked placements first (never moved or dropped).
  const sortedLocked = [...(options.lockedPlacements ?? [])].sort(
    (a, b) =>
      a.courseCode.localeCompare(b.courseCode) || a.assignmentId.localeCompare(b.assignmentId)
  );
  for (const locked of sortedLocked) {
    placements.push({ ...locked, isLocked: true });
    placedCourseIds.add(locked.courseId);
    const slot = model.slotById.get(locked.slotId);
    if (slot) {
      dayUsage.set(slot.day, (dayUsage.get(slot.day) ?? 0) + 1);
    }
  }

  // Helper: check hard collision constraints for placing `course` at `(roomId, slot)`.
  function hasHardCollision(course: CourseCatalogItem, roomId: Uuid, slot: TimeSlot): boolean {
    const courseFaculty = model.facultyByCourseId.get(course.id);

    for (const existing of placements) {
      const existingSlot = model.slotById.get(existing.slotId);
      if (!existingSlot || !doTimeSlotsOverlap(slot, existingSlot)) {
        continue;
      }

      // Room double-booking check
      if (existing.roomId === roomId) {
        return true;
      }

      // Shared faculty collision check
      const existingFaculty = model.facultyByCourseId.get(existing.courseId);
      if (courseFaculty && existingFaculty && courseFaculty === existingFaculty) {
        return true;
      }

      // Student selection collision check
      for (const sel of model.studentSelections) {
        if (
          sel.selectedCourseCodes.includes(course.code) &&
          sel.selectedCourseCodes.includes(existing.courseCode)
        ) {
          return true;
        }
      }
    }
    return false;
  }

  // 2. Bounded MRV + best-fit placement loop.
  const remainingCourses = orderCoursesMostConstrainedFirst(
    model.courses.filter((c) => !placedCourseIds.has(c.id)),
    model.compatibleRoomIdsByCourseId
  );

  let iterations = 0;
  let timedOut = false;

  for (const course of remainingCourses) {
    if (timedOut) {
      unplacedCourseIds.push(course.id);
      continue;
    }

    const compatibleRoomIds = model.compatibleRoomIdsByCourseId.get(course.id) ?? [];
    let bestCandidate: { roomId: Uuid; slot: TimeSlot; score: number } | undefined;

    for (const slot of model.timeSlots) {
      for (const roomId of compatibleRoomIds) {
        iterations += 1;
        if (iterations > maxIterations) {
          timedOut = true;
          break;
        }

        if (hasHardCollision(course, roomId, slot)) {
          continue;
        }

        const room = model.roomById.get(roomId);
        if (!room) {
          continue;
        }

        // Lower score is better: prioritize balanced day spread, then tightest room capacity fit.
        const dayLoad = dayUsage.get(slot.day) ?? 0;
        const capacitySlack = room.capacity - course.expectedEnrollment;
        const score = dayLoad * 1000 + capacitySlack;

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
        "cbcs-assignment",
        `${options.workspaceId}:${options.versionNumber}:${course.id}:A`
      );
      placements.push({
        assignmentId,
        courseId: course.id,
        courseCode: course.code,
        section: "A",
        roomId: bestCandidate.roomId,
        slotId: bestCandidate.slot.id,
        enrolledCount: course.expectedEnrollment,
        isLocked: false,
      });
      placedCourseIds.add(course.id);
      dayUsage.set(bestCandidate.slot.day, (dayUsage.get(bestCandidate.slot.day) ?? 0) + 1);
    } else {
      unplacedCourseIds.push(course.id);
    }
  }

  // Deterministic placement ordering by courseCode then assignmentId.
  placements.sort(
    (a, b) =>
      a.courseCode.localeCompare(b.courseCode) || a.assignmentId.localeCompare(b.assignmentId)
  );
  unplacedCourseIds.sort();

  const totalCreditsPlanned = computePlannedCredits(placements, model.courseById);

  const output: CoursePlannerOutputPayload = {
    workflowKind: "course-planner",
    totalCreditsPlanned,
    placements,
    unplacedCourseIds,
  };

  // 3. Independently validate the generated output with CP-54 validator.
  const validation = validateCbcsSchedule({
    workspaceId: options.workspaceId,
    versionNumber: options.versionNumber,
    input: options.input,
    output,
    constraints,
    context,
    validatedAt: options.generatedAt,
  });

  let status: SolverRunStatus = "completed";
  if (timedOut) {
    status = "timed_out";
  } else if (!validation.isValid || unplacedCourseIds.length > 0) {
    status = "infeasible";
  }

  const explanations: string[] = [
    `Generated with bounded deterministic heuristic (${CBCS_GENERATOR_ALGORITHM}); global optimality is not guaranteed.`,
    `Placed ${placements.length} of ${model.courses.length} course(s); total planned credits: ${totalCreditsPlanned}.`,
  ];
  if (sortedLocked.length > 0) {
    explanations.push(
      `Preserved ${sortedLocked.length} locked assignment(s) without modification.`
    );
  }
  if (timedOut) {
    explanations.push(
      `Iteration bound (${maxIterations}) reached before completing placement search.`
    );
  }
  if (unplacedCourseIds.length > 0) {
    explanations.push(
      `Could not place ${unplacedCourseIds.length} course(s) under current rooms, slots, and hard constraints.`
    );
  }
  if (validation.hardViolationCount > 0) {
    explanations.push(
      `Validation reported ${validation.hardViolationCount} hard violation(s) that must be resolved before publishing.`
    );
  }

  const constraintSetHash = computeConstraintSetHash(constraints);
  const scheduleId = deterministicUuid(
    "cbcs-schedule",
    `${options.workspaceId}:${options.versionNumber}:${constraintSetHash}:${status}`
  );

  const schedule: GeneratedSchedule<"course-planner"> = {
    id: scheduleId,
    workspaceId: options.workspaceId,
    versionNumber: options.versionNumber,
    workflowKind: "course-planner",
    status,
    output,
    assignments: toAllocationAssignments(options.workspaceId, options.versionNumber, placements),
    hardConstraintsPassed: validation.isValid,
    softScore: validation.softScore,
    explanations,
    metadata: {
      solverVersion: SOLVER_VERSION,
      algorithm: CBCS_GENERATOR_ALGORITHM,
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
