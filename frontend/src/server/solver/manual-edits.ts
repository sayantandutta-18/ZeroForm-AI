/**
 * Manual Assignment Edit, Lock/Unlock, Safe Regeneration & Revalidation (CP-64).
 *
 * Supports moving assignments, toggling lock flags, preserving locked items
 * during bounded regeneration, and immediately revalidating against all hard
 * and soft rules across all four ZeroForm AI workflows.
 *
 * Pure module: reuses CP-58..CP-63 solver modules and canonical `@/types` contracts.
 */

import type {
  AllocationAssignment,
  AssignmentPosition,
  ConstraintRule,
  CoursePlannerOutputPayload,
  ExamSeat,
  ExamSeatingInputPayload,
  ExamSeatingOutputPayload,
  GeneratedSchedule,
  IsoTimestamp,
  StudentArrangementInputPayload,
  StudentArrangementOutputPayload,
  StudentTeamPod,
  TeacherScheduleOutputPayload,
  Uuid,
  ValidationReport,
  WorkflowInputPayload,
} from "@/types";
import { buildExamSeatingModel } from "./exam-model.ts";
import { solveWorkflow } from "./shared-solver.ts";
import { buildStudentArrangementModel, getNormalizedStudentSkills } from "./student-model.ts";
import {
  formatUnifiedValidationReport,
  validateWorkflowSchedule,
  type CrossWorkflowValidationView,
} from "./validation-report.ts";

/* -------------------------------------------------------------------------- */
/* Error & Result Types                                                       */
/* -------------------------------------------------------------------------- */

export type ManualEditErrorCode =
  "ASSIGNMENT_NOT_FOUND" | "DESTINATION_NOT_FOUND" | "WORKFLOW_MISMATCH" | "SLOT_REQUIRED";

export class ManualEditError extends Error {
  readonly code: ManualEditErrorCode;

  constructor(code: ManualEditErrorCode, message: string) {
    super(message);
    this.name = "ManualEditError";
    this.code = code;
  }
}

export interface MoveDestination {
  readonly resourceId: Uuid;
  readonly slotId: Uuid | null;
  readonly position?: AssignmentPosition;
  readonly seatId?: Uuid;
}

export interface ApplyManualMoveOptions {
  readonly schedule: GeneratedSchedule;
  readonly input: WorkflowInputPayload;
  readonly constraints?: readonly ConstraintRule[];
  readonly assignmentId: Uuid;
  readonly destination: MoveDestination;
  readonly lockAfterMove?: boolean;
  readonly validatedAt: IsoTimestamp;
}

export interface ManualEditResult {
  readonly schedule: GeneratedSchedule;
  readonly validationReport: ValidationReport;
  readonly validationView: CrossWorkflowValidationView;
  readonly movedAssignmentId: Uuid;
  readonly hardConstraintsPassed: boolean;
}

export interface SafeRegenerateOptions {
  readonly workspaceId: Uuid;
  readonly versionNumber: number;
  readonly input: WorkflowInputPayload;
  readonly previousSchedule: GeneratedSchedule;
  readonly constraints?: readonly ConstraintRule[];
  readonly preserveLockedAssignments?: boolean;
  readonly maxIterations?: number;
  readonly timeoutMs?: number;
  readonly generatedBy: Uuid;
  readonly generatedAt: IsoTimestamp;
}

export interface SafeRegenerateResult {
  readonly schedule: GeneratedSchedule;
  readonly validationReport: ValidationReport;
  readonly validationView: CrossWorkflowValidationView;
  readonly lockedPreservedCount: number;
}

/* -------------------------------------------------------------------------- */
/* Lock / Unlock Helpers                                                      */
/* -------------------------------------------------------------------------- */

function updateAllocationLocks(
  assignments: readonly AllocationAssignment[],
  targetId: Uuid,
  isLocked: boolean
): readonly AllocationAssignment[] {
  return assignments.map((a) =>
    a.id === targetId || a.resourceId === targetId ? { ...a, isLocked } : a
  );
}

/**
 * Toggles `isLocked` on a specific assignment (or team pod in student-arrangement)
 * across both `schedule.output` and `schedule.assignments`.
 */
export function toggleAssignmentLock(
  schedule: GeneratedSchedule,
  assignmentOrTeamId: Uuid,
  isLocked: boolean
): GeneratedSchedule {
  let found = false;

  switch (schedule.output.workflowKind) {
    case "course-planner": {
      const out = schedule.output as CoursePlannerOutputPayload;
      const placements = out.placements.map((p) => {
        if (p.assignmentId === assignmentOrTeamId) {
          found = true;
          return { ...p, isLocked };
        }
        return p;
      });
      if (!found) {
        throw new ManualEditError(
          "ASSIGNMENT_NOT_FOUND",
          `Course placement "${assignmentOrTeamId}" not found.`
        );
      }
      return {
        ...schedule,
        output: { ...out, placements },
        assignments: updateAllocationLocks(schedule.assignments, assignmentOrTeamId, isLocked),
      };
    }

    case "exam-seating": {
      const out = schedule.output as ExamSeatingOutputPayload;
      const allocations = out.allocations.map((a) => {
        if (a.assignmentId === assignmentOrTeamId) {
          found = true;
          return { ...a, isLocked };
        }
        return a;
      });
      if (!found) {
        throw new ManualEditError(
          "ASSIGNMENT_NOT_FOUND",
          `Exam seat allocation "${assignmentOrTeamId}" not found.`
        );
      }
      return {
        ...schedule,
        output: { ...out, allocations },
        assignments: updateAllocationLocks(schedule.assignments, assignmentOrTeamId, isLocked),
      };
    }

    case "student-arrangement": {
      const out = schedule.output as StudentArrangementOutputPayload;
      const teams = out.teams.map((t) => {
        if (t.teamId === assignmentOrTeamId) {
          found = true;
          return { ...t, isLocked };
        }
        return t;
      });
      if (!found) {
        const matchingAssign = schedule.assignments.find((a) => a.id === assignmentOrTeamId);
        if (matchingAssign) {
          found = true;
          const updatedTeams = out.teams.map((t) =>
            t.teamId === matchingAssign.resourceId ? { ...t, isLocked } : t
          );
          return {
            ...schedule,
            output: { ...out, teams: updatedTeams },
            assignments: updateAllocationLocks(
              schedule.assignments,
              matchingAssign.resourceId,
              isLocked
            ),
          };
        }
        throw new ManualEditError(
          "ASSIGNMENT_NOT_FOUND",
          `Student team "${assignmentOrTeamId}" not found.`
        );
      }
      return {
        ...schedule,
        output: { ...out, teams },
        assignments: updateAllocationLocks(schedule.assignments, assignmentOrTeamId, isLocked),
      };
    }

    case "teacher-schedule": {
      const out = schedule.output as TeacherScheduleOutputPayload;
      const assignments = out.assignments.map((a) => {
        if (a.assignmentId === assignmentOrTeamId) {
          found = true;
          return { ...a, isLocked };
        }
        return a;
      });
      if (!found) {
        throw new ManualEditError(
          "ASSIGNMENT_NOT_FOUND",
          `Teaching assignment "${assignmentOrTeamId}" not found.`
        );
      }
      return {
        ...schedule,
        output: { ...out, assignments },
        assignments: updateAllocationLocks(schedule.assignments, assignmentOrTeamId, isLocked),
      };
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Manual Move & Immediate Revalidation                                       */
/* -------------------------------------------------------------------------- */

function resolveTargetExamSeat(
  input: ExamSeatingInputPayload,
  destination: MoveDestination
): ExamSeat | undefined {
  const model = buildExamSeatingModel(input);
  if (destination.seatId) {
    return model.seatById.get(destination.seatId);
  }
  const roomSeats = model.seatsByRoomId.get(destination.resourceId);
  if (!roomSeats) {
    return undefined;
  }
  if (destination.position?.row !== undefined && destination.position?.column !== undefined) {
    return roomSeats.find(
      (s) => s.row === destination.position?.row && s.column === destination.position?.column
    );
  }
  return roomSeats.find((s) => !s.isBlocked);
}

function recomputeStudentPodSkills(
  team: StudentTeamPod,
  input: StudentArrangementInputPayload
): StudentTeamPod {
  const model = buildStudentArrangementModel(input);
  const covered = new Set<string>();
  for (const sid of team.memberStudentIds) {
    const student = model.studentById.get(sid);
    if (!student) {
      continue;
    }
    for (const skill of getNormalizedStudentSkills(student)) {
      covered.add(skill);
    }
  }
  const missing = model.requiredSkillsNormalized.filter((req) => !covered.has(req));
  return {
    ...team,
    coveredSkills: [...covered].sort((a, b) => a.localeCompare(b)),
    missingSkills: [...missing].sort((a, b) => a.localeCompare(b)),
  };
}

/**
 * Applies a manual move to an existing schedule, optionally locks the moved
 * assignment, and immediately revalidates all workflow rules.
 * Invalid moves remain flagged explicitly in `validationReport`.
 */
export function applyManualAssignmentMove(options: ApplyManualMoveOptions): ManualEditResult {
  if (options.schedule.workflowKind !== options.input.workflowKind) {
    throw new ManualEditError(
      "WORKFLOW_MISMATCH",
      `Schedule workflowKind "${options.schedule.workflowKind}" does not match input "${options.input.workflowKind}".`
    );
  }

  const lockAfterMove = options.lockAfterMove ?? true;
  let updatedSchedule: GeneratedSchedule = options.schedule;

  switch (options.schedule.output.workflowKind) {
    case "course-planner": {
      if (!options.destination.slotId) {
        throw new ManualEditError("SLOT_REQUIRED", "A target slotId is required to move a course.");
      }
      const out = options.schedule.output as CoursePlannerOutputPayload;
      let found = false;
      const placements = out.placements.map((p) => {
        if (p.assignmentId === options.assignmentId) {
          found = true;
          return {
            ...p,
            roomId: options.destination.resourceId,
            slotId: options.destination.slotId!,
            isLocked: lockAfterMove,
          };
        }
        return p;
      });
      if (!found) {
        throw new ManualEditError(
          "ASSIGNMENT_NOT_FOUND",
          `Course placement "${options.assignmentId}" not found.`
        );
      }
      updatedSchedule = {
        ...options.schedule,
        output: { ...out, placements },
        assignments: options.schedule.assignments.map((a) =>
          a.id === options.assignmentId
            ? {
                ...a,
                resourceId: options.destination.resourceId,
                slotId: options.destination.slotId,
                isLocked: lockAfterMove,
              }
            : a
        ),
      };
      break;
    }

    case "exam-seating": {
      const out = options.schedule.output as ExamSeatingOutputPayload;
      const targetSeat = resolveTargetExamSeat(
        options.input as ExamSeatingInputPayload,
        options.destination
      );
      if (!targetSeat) {
        throw new ManualEditError(
          "DESTINATION_NOT_FOUND",
          `Target exam seat could not be resolved in room "${options.destination.resourceId}".`
        );
      }
      let found = false;
      const allocations = out.allocations.map((a) => {
        if (a.assignmentId === options.assignmentId) {
          found = true;
          return {
            ...a,
            roomId: targetSeat.roomId,
            seatId: targetSeat.id,
            seatLabel: targetSeat.label,
            isLocked: lockAfterMove,
          };
        }
        return a;
      });
      if (!found) {
        throw new ManualEditError(
          "ASSIGNMENT_NOT_FOUND",
          `Exam allocation "${options.assignmentId}" not found.`
        );
      }
      updatedSchedule = {
        ...options.schedule,
        output: { ...out, allocations },
        assignments: options.schedule.assignments.map((a) =>
          a.id === options.assignmentId
            ? {
                ...a,
                resourceId: targetSeat.roomId,
                position: { row: targetSeat.row, column: targetSeat.column },
                isLocked: lockAfterMove,
                metadata: {
                  ...a.metadata,
                  seatId: targetSeat.id,
                  seatLabel: targetSeat.label,
                },
              }
            : a
        ),
      };
      break;
    }

    case "student-arrangement": {
      const out = options.schedule.output as StudentArrangementOutputPayload;
      const stuInput = options.input as StudentArrangementInputPayload;
      const assign = options.schedule.assignments.find((a) => a.id === options.assignmentId);
      if (!assign) {
        throw new ManualEditError(
          "ASSIGNMENT_NOT_FOUND",
          `Student assignment "${options.assignmentId}" not found.`
        );
      }
      const studentId = assign.entityId;
      const targetTeamExists = out.teams.some((t) => t.teamId === options.destination.resourceId);
      if (!targetTeamExists) {
        throw new ManualEditError(
          "DESTINATION_NOT_FOUND",
          `Target team "${options.destination.resourceId}" not found.`
        );
      }

      const teams = out.teams.map((team) => {
        const filtered = team.memberStudentIds.filter((id) => id !== studentId);
        if (team.teamId === options.destination.resourceId) {
          const nextMembers = [...filtered, studentId].sort();
          return recomputeStudentPodSkills(
            { ...team, memberStudentIds: nextMembers, isLocked: lockAfterMove || team.isLocked },
            stuInput
          );
        }
        return recomputeStudentPodSkills({ ...team, memberStudentIds: filtered }, stuInput);
      });

      updatedSchedule = {
        ...options.schedule,
        output: { ...out, teams },
        assignments: options.schedule.assignments.map((a) =>
          a.id === options.assignmentId
            ? {
                ...a,
                resourceId: options.destination.resourceId,
                isLocked: lockAfterMove,
              }
            : a
        ),
      };
      break;
    }

    case "teacher-schedule": {
      if (!options.destination.slotId) {
        throw new ManualEditError(
          "SLOT_REQUIRED",
          "A target slotId is required to move a teaching assignment."
        );
      }
      const out = options.schedule.output as TeacherScheduleOutputPayload;
      let found = false;
      const assignments = out.assignments.map((a) => {
        if (a.assignmentId === options.assignmentId) {
          found = true;
          return {
            ...a,
            roomId: options.destination.resourceId,
            slotId: options.destination.slotId!,
            isLocked: lockAfterMove,
          };
        }
        return a;
      });
      if (!found) {
        throw new ManualEditError(
          "ASSIGNMENT_NOT_FOUND",
          `Teaching assignment "${options.assignmentId}" not found.`
        );
      }
      updatedSchedule = {
        ...options.schedule,
        output: { ...out, assignments },
        assignments: options.schedule.assignments.map((a) =>
          a.id === options.assignmentId
            ? {
                ...a,
                resourceId: options.destination.resourceId,
                slotId: options.destination.slotId,
                isLocked: lockAfterMove,
              }
            : a
        ),
      };
      break;
    }
  }

  const { report, outcome } = validateWorkflowSchedule({
    workspaceId: updatedSchedule.workspaceId,
    versionNumber: updatedSchedule.versionNumber,
    workflowKind: updatedSchedule.workflowKind,
    input: options.input,
    output: updatedSchedule.output,
    constraints: options.constraints,
    validatedAt: options.validatedAt,
  });

  const finalSchedule: GeneratedSchedule = {
    ...updatedSchedule,
    hardConstraintsPassed: report.isValid,
    softScore: outcome?.softScore ?? updatedSchedule.softScore,
    explanations: [
      `Manual edit applied to "${options.assignmentId}" (locked=${lockAfterMove}) and revalidated.`,
      ...updatedSchedule.explanations.filter((e) => !e.startsWith("Manual edit applied to")),
    ],
  };

  return {
    schedule: finalSchedule,
    validationReport: report,
    validationView: formatUnifiedValidationReport(finalSchedule.workflowKind, report),
    movedAssignmentId: options.assignmentId,
    hardConstraintsPassed: report.isValid,
  };
}

/**
 * Safely regenerates unlocked portions of a schedule while preserving locked
 * assignments/teams and revalidating the resulting schedule.
 */
export function safeRegenerateAroundLocks(options: SafeRegenerateOptions): SafeRegenerateResult {
  const solved = solveWorkflow({
    workspaceId: options.workspaceId,
    versionNumber: options.versionNumber,
    workflowKind: options.previousSchedule.workflowKind,
    input: options.input,
    constraints: options.constraints,
    previousSchedule: options.previousSchedule,
    preserveLockedAssignments: options.preserveLockedAssignments ?? true,
    maxIterations: options.maxIterations,
    timeoutMs: options.timeoutMs,
    generatedBy: options.generatedBy,
    generatedAt: options.generatedAt,
  });

  const { report } = validateWorkflowSchedule({
    workspaceId: options.workspaceId,
    versionNumber: options.versionNumber,
    workflowKind: solved.schedule.workflowKind,
    input: options.input,
    output: solved.schedule.output,
    constraints: options.constraints,
    validatedAt: options.generatedAt,
  });

  return {
    schedule: solved.schedule,
    validationReport: report,
    validationView: formatUnifiedValidationReport(solved.schedule.workflowKind, report),
    lockedPreservedCount: solved.lockedPreservedCount,
  };
}
