/**
 * Deterministic CBCS Course Planner conflict & policy validator (CP-54).
 *
 * Evaluates room capacity, room capability, room/time overlaps, faculty/student
 * time collisions, duplicate enrollments, unplaced courses, credit policy bounds,
 * decimal credit rules, input completeness, and balanced day spread.
 *
 * Pure module: reuses CP-51 (`evaluateRules`), CP-52 (`time-resources`), and
 * CP-53 (`cbcs-model`) with canonical contracts from `@/types`.
 */

import type {
  ConstraintRule,
  CoursePlannerInputPayload,
  CoursePlannerOutputPayload,
  IsoTimestamp,
  Uuid,
} from "@/types";
import {
  buildCbcsPlannerModel,
  computePlannedCredits,
  isDecimalCredit,
  validateCbcsModelCompleteness,
  type CbcsExtendedContext,
  type CbcsPlannerModel,
} from "./cbcs-model.ts";
import {
  evaluateRules,
  formatRuleExplanation,
  type RuleEngineOutcome,
  type RuleEvaluator,
  type RuleFindingDraft,
} from "./constraints.ts";
import { doTimeSlotsOverlap, hasRequiredCapabilities } from "./time-resources.ts";

export interface ValidateCbcsScheduleInput {
  readonly workspaceId: Uuid;
  readonly versionNumber: number;
  readonly input: CoursePlannerInputPayload;
  readonly output: CoursePlannerOutputPayload;
  readonly constraints?: readonly ConstraintRule[];
  readonly context?: CbcsExtendedContext;
  readonly validatedAt: IsoTimestamp;
}

interface CbcsValidationData {
  readonly model: CbcsPlannerModel;
  readonly input: CoursePlannerInputPayload;
  readonly output: CoursePlannerOutputPayload;
  readonly context: CbcsExtendedContext;
  readonly plannedCredits: number;
}

function buildCbcsEvaluators(): Readonly<Record<string, RuleEvaluator<CbcsValidationData>>> {
  return {
    SYS_INPUT_COMPLETENESS: (data, _rule, def) => {
      const result = validateCbcsModelCompleteness(data.input, data.context);
      return result.issues
        .filter((issue) => issue.code !== "DECIMAL_CREDIT_DISALLOWED")
        .map((issue): RuleFindingDraft => ({
          ruleCode: def.code,
          entityRefs: issue.entityRefs,
          message: `Input completeness issue (${issue.code}).`,
          explanation: formatRuleExplanation(def.explanationTemplate, {
            missingField: issue.message,
          }),
          suggestedAction: def.suggestedAction,
        }));
    },

    SYS_ROOM_CAPACITY: (data, _rule, def) => {
      const findings: RuleFindingDraft[] = [];
      for (const placement of data.output.placements) {
        const room = data.model.roomById.get(placement.roomId);
        if (!room) {
          findings.push({
            ruleCode: def.code,
            entityRefs: [placement.courseId, placement.roomId],
            message: `Course ${placement.courseCode} references missing room ${placement.roomId}.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              roomCode: placement.roomId,
              capacity: 0,
              required: placement.enrolledCount,
            }),
          });
          continue;
        }
        if (placement.enrolledCount > room.capacity) {
          findings.push({
            ruleCode: def.code,
            entityRefs: [placement.courseId, placement.roomId, placement.slotId],
            message: `Room ${room.code} capacity exceeded by ${placement.courseCode} (${placement.enrolledCount}/${room.capacity}).`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              roomCode: room.code,
              capacity: room.capacity,
              required: placement.enrolledCount,
            }),
          });
        }
      }
      return findings;
    },

    SYS_ROOM_CAPABILITY: (data, _rule, def) => {
      const findings: RuleFindingDraft[] = [];
      for (const placement of data.output.placements) {
        const room = data.model.roomById.get(placement.roomId);
        const course = data.model.courseById.get(placement.courseId);
        if (!room || !course) {
          continue;
        }
        const check = hasRequiredCapabilities(room, course.requiredCapabilities);
        if (!check.satisfied) {
          for (const missingCap of check.missing) {
            findings.push({
              ruleCode: def.code,
              entityRefs: [placement.courseId, placement.roomId, placement.slotId],
              message: `Room ${room.code} lacks capability "${missingCap}" required by ${course.code}.`,
              explanation: formatRuleExplanation(def.explanationTemplate, {
                roomCode: room.code,
                missingCapability: missingCap,
                entityLabel: course.code,
              }),
            });
          }
        }
      }
      return findings;
    },

    SYS_ROOM_TIME_OVERLAP: (data, _rule, def) => {
      const findings: RuleFindingDraft[] = [];
      const placements = [...data.output.placements].sort(
        (a, b) =>
          a.roomId.localeCompare(b.roomId) ||
          a.slotId.localeCompare(b.slotId) ||
          a.courseCode.localeCompare(b.courseCode) ||
          a.assignmentId.localeCompare(b.assignmentId)
      );

      for (let i = 0; i < placements.length; i += 1) {
        const pA = placements[i];
        if (!pA) {
          continue;
        }
        const slotA = data.model.slotById.get(pA.slotId);
        const roomA = data.model.roomById.get(pA.roomId);
        if (!slotA || !roomA) {
          continue;
        }
        for (let j = i + 1; j < placements.length; j += 1) {
          const pB = placements[j];
          if (!pB || pA.roomId !== pB.roomId) {
            continue;
          }
          const slotB = data.model.slotById.get(pB.slotId);
          if (!slotB) {
            continue;
          }
          if (doTimeSlotsOverlap(slotA, slotB)) {
            findings.push({
              ruleCode: def.code,
              entityRefs: [pA.courseId, pB.courseId, pA.roomId, pA.slotId],
              message: `Room ${roomA.code} double-booked by ${pA.courseCode} and ${pB.courseCode} (${slotA.label}).`,
              explanation: formatRuleExplanation(def.explanationTemplate, {
                roomCode: roomA.code,
                slotLabel: slotA.label,
              }),
            });
          }
        }
      }
      return findings;
    },

    CBCS_CREDIT_MIN: (data, _rule, def) => {
      if (data.plannedCredits < data.model.creditPolicy.minCredits) {
        return [
          {
            ruleCode: def.code,
            entityRefs: data.output.placements.map((p) => p.courseId),
            message: `Planned credits ${data.plannedCredits} below minimum ${data.model.creditPolicy.minCredits}.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              planned: data.plannedCredits,
              minimum: data.model.creditPolicy.minCredits,
            }),
          },
        ];
      }
      return [];
    },

    CBCS_CREDIT_MAX: (data, _rule, def) => {
      if (data.plannedCredits > data.model.creditPolicy.maxCredits) {
        return [
          {
            ruleCode: def.code,
            entityRefs: data.output.placements.map((p) => p.courseId),
            message: `Planned credits ${data.plannedCredits} exceeds maximum ${data.model.creditPolicy.maxCredits}.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              planned: data.plannedCredits,
              maximum: data.model.creditPolicy.maxCredits,
            }),
          },
        ];
      }
      return [];
    },

    CBCS_DECIMAL_CREDIT_POLICY: (data, _rule, def) => {
      if (data.model.creditPolicy.allowDecimalCredits) {
        return [];
      }
      const findings: RuleFindingDraft[] = [];
      for (const course of data.model.courses) {
        if (isDecimalCredit(course.credits)) {
          findings.push({
            ruleCode: def.code,
            entityRefs: [course.id],
            message: `Course ${course.code} has decimal credits (${course.credits}).`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              courseCode: course.code,
              credits: course.credits,
            }),
          });
        }
      }
      return findings;
    },

    CBCS_DUPLICATE_COURSE: (data, _rule, def) => {
      const counts = new Map<Uuid, number>();
      for (const placement of data.output.placements) {
        counts.set(placement.courseId, (counts.get(placement.courseId) ?? 0) + 1);
      }

      const findings: RuleFindingDraft[] = [];
      for (const [courseId, count] of counts.entries()) {
        if (count <= 1) {
          continue;
        }
        const course = data.model.courseById.get(courseId);
        if (course?.allowDuplicateEnrollment) {
          continue;
        }
        findings.push({
          ruleCode: def.code,
          entityRefs: [courseId],
          message: `Course ${course?.code ?? courseId} is placed ${count} times.`,
          explanation: formatRuleExplanation(def.explanationTemplate, {
            courseCode: course?.code ?? courseId,
            count,
          }),
        });
      }
      return findings;
    },

    CBCS_COURSE_UNPLACED: (data, _rule, def) => {
      const placedIds = new Set(data.output.placements.map((p) => p.courseId));
      const reportedIds = new Set<Uuid>();
      const findings: RuleFindingDraft[] = [];

      for (const course of data.model.courses) {
        if (!placedIds.has(course.id)) {
          reportedIds.add(course.id);
          findings.push({
            ruleCode: def.code,
            entityRefs: [course.id],
            message: `Course ${course.code} is unplaced.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              courseCode: course.code,
            }),
          });
        }
      }

      for (const unplacedId of data.output.unplacedCourseIds) {
        if (reportedIds.has(unplacedId)) {
          continue;
        }
        const course = data.model.courseById.get(unplacedId);
        findings.push({
          ruleCode: def.code,
          entityRefs: [unplacedId],
          message: `Course ${course?.code ?? unplacedId} is marked unplaced.`,
          explanation: formatRuleExplanation(def.explanationTemplate, {
            courseCode: course?.code ?? unplacedId,
          }),
        });
      }

      return findings;
    },

    CBCS_COURSE_OVERLAP: (data, _rule, def) => {
      const findings: RuleFindingDraft[] = [];
      const placements = [...data.output.placements].sort(
        (a, b) =>
          a.slotId.localeCompare(b.slotId) ||
          a.courseCode.localeCompare(b.courseCode) ||
          a.assignmentId.localeCompare(b.assignmentId)
      );

      for (let i = 0; i < placements.length; i += 1) {
        const pA = placements[i];
        if (!pA) {
          continue;
        }
        const slotA = data.model.slotById.get(pA.slotId);
        if (!slotA) {
          continue;
        }

        for (let j = i + 1; j < placements.length; j += 1) {
          const pB = placements[j];
          if (!pB) {
            continue;
          }
          const slotB = data.model.slotById.get(pB.slotId);
          if (!slotB || !doTimeSlotsOverlap(slotA, slotB)) {
            continue;
          }

          // Faculty collision check (when faculty context is provided)
          const facultyA = data.model.facultyByCourseId.get(pA.courseId);
          const facultyB = data.model.facultyByCourseId.get(pB.courseId);
          if (facultyA && facultyB && facultyA === facultyB) {
            findings.push({
              ruleCode: def.code,
              entityRefs: [pA.courseId, pB.courseId, facultyA, pA.slotId],
              message: `Faculty collision between ${pA.courseCode} and ${pB.courseCode} (${slotA.label}).`,
              explanation: formatRuleExplanation(def.explanationTemplate, {
                courseA: pA.courseCode,
                courseB: pB.courseCode,
                slotLabel: `${slotA.label} (shared faculty)`,
              }),
            });
          }

          // Student selection collision check (when student selections are provided)
          for (const selection of data.model.studentSelections) {
            const hasA = selection.selectedCourseCodes.includes(pA.courseCode);
            const hasB = selection.selectedCourseCodes.includes(pB.courseCode);
            if (hasA && hasB) {
              findings.push({
                ruleCode: def.code,
                entityRefs: [pA.courseId, pB.courseId, selection.studentId, pA.slotId],
                message: `Student collision between ${pA.courseCode} and ${pB.courseCode} (${slotA.label}).`,
                explanation: formatRuleExplanation(def.explanationTemplate, {
                  courseA: pA.courseCode,
                  courseB: pB.courseCode,
                  slotLabel: `${slotA.label} (student conflict)`,
                }),
              });
            }
          }
        }
      }

      return findings;
    },

    CBCS_BALANCED_DAY_SPREAD: (data, _rule, def) => {
      if (data.output.placements.length <= 2) {
        return [];
      }
      const countsByDay = new Map<string, { count: number; courseIds: Uuid[] }>();
      for (const placement of data.output.placements) {
        const slot = data.model.slotById.get(placement.slotId);
        if (!slot) {
          continue;
        }
        const entry = countsByDay.get(slot.day) ?? { count: 0, courseIds: [] };
        entry.count += 1;
        entry.courseIds.push(placement.courseId);
        countsByDay.set(slot.day, entry);
      }

      const activeDays = Math.max(1, countsByDay.size);
      const target = Math.ceil(data.output.placements.length / activeDays);
      const findings: RuleFindingDraft[] = [];

      const sortedDays = [...countsByDay.keys()].sort();
      for (const day of sortedDays) {
        const entry = countsByDay.get(day);
        if (!entry) {
          continue;
        }
        if (entry.count > target + 1 || (activeDays === 1 && entry.count >= 3)) {
          findings.push({
            ruleCode: def.code,
            entityRefs: entry.courseIds,
            message: `Day ${day} has ${entry.count} courses scheduled (target <= ${target}).`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              day,
              count: entry.count,
              target,
            }),
          });
        }
      }

      return findings;
    },
  };
}

/**
 * Validates a CBCS Course Planner output deterministically against all hard and soft rules.
 */
export function validateCbcsSchedule(params: ValidateCbcsScheduleInput): RuleEngineOutcome {
  const context = params.context ?? {};
  const model = buildCbcsPlannerModel(params.input, context);
  const plannedCredits = computePlannedCredits(params.output.placements, model.courseById);

  return evaluateRules<CbcsValidationData>(
    {
      workspaceId: params.workspaceId,
      versionNumber: params.versionNumber,
      workflowKind: "course-planner",
      rules: params.constraints ?? [],
      data: {
        model,
        input: params.input,
        output: params.output,
        context,
        plannedCredits,
      },
      validatedAt: params.validatedAt,
    },
    buildCbcsEvaluators()
  );
}
