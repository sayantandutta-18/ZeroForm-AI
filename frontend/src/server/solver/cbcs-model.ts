/**
 * CBCS Course Planner normalized domain model, completeness checks,
 * prerequisite cycle detection, and synthetic test fixtures (CP-53).
 *
 * Pure module: reuses canonical types from `@/types` without modifying or redefining them.
 * Optional `prerequisites`, `studentSelections`, and `facultyByCourseId` are accepted as
 * solver-side context until Laptop 2 decides whether to promote them into `CoursePlannerInputPayload`.
 */

import type {
  CourseCatalogItem,
  CoursePlacement,
  CoursePlannerInputPayload,
  CreditPolicyBounds,
  RoomResource,
  TimeSlot,
  Uuid,
} from "@/types";
import { deterministicUuid } from "./constraints.ts";
import {
  findCompatibleRooms,
  sortRoomsDeterministically,
  sortTimeSlotsDeterministically,
} from "./time-resources.ts";

/* -------------------------------------------------------------------------- */
/* Solver-Side CBCS Model Types                                               */
/* -------------------------------------------------------------------------- */

export interface CbcsPrerequisiteRule {
  readonly courseCode: string;
  readonly requiresCourseCodes: readonly string[];
}

export interface CbcsStudentSelection {
  readonly studentId: Uuid;
  readonly selectedCourseCodes: readonly string[];
}

export interface CbcsExtendedContext {
  readonly prerequisites?: readonly CbcsPrerequisiteRule[];
  readonly studentSelections?: readonly CbcsStudentSelection[];
  readonly facultyByCourseId?: Readonly<Record<Uuid, Uuid>>;
}

export type CbcsModelIssueCode =
  | "MISSING_ACADEMIC_TERM"
  | "EMPTY_COURSES"
  | "EMPTY_ROOMS"
  | "EMPTY_TIME_SLOTS"
  | "DUPLICATE_COURSE_ID"
  | "DUPLICATE_ROOM_ID"
  | "DUPLICATE_SLOT_ID"
  | "INVALID_CREDIT_POLICY"
  | "DECIMAL_CREDIT_DISALLOWED"
  | "NO_COMPATIBLE_ROOM"
  | "INSUFFICIENT_AVAILABLE_CREDITS"
  | "UNKNOWN_PREREQUISITE"
  | "PREREQUISITE_CYCLE"
  | "UNKNOWN_SELECTED_COURSE";

export interface CbcsModelIssue {
  readonly code: CbcsModelIssueCode;
  readonly message: string;
  readonly entityRefs: readonly Uuid[];
  readonly relatedCodes: readonly string[];
}

export interface CbcsPlannerModel {
  readonly academicTerm: string;
  readonly creditPolicy: CreditPolicyBounds;
  readonly courses: readonly CourseCatalogItem[];
  readonly rooms: readonly RoomResource[];
  readonly timeSlots: readonly TimeSlot[];
  readonly courseById: ReadonlyMap<Uuid, CourseCatalogItem>;
  readonly courseByCode: ReadonlyMap<string, CourseCatalogItem>;
  readonly roomById: ReadonlyMap<Uuid, RoomResource>;
  readonly slotById: ReadonlyMap<Uuid, TimeSlot>;
  readonly compatibleRoomIdsByCourseId: ReadonlyMap<Uuid, readonly Uuid[]>;
  readonly prerequisitesByCourseCode: ReadonlyMap<string, readonly string[]>;
  readonly studentSelections: readonly CbcsStudentSelection[];
  readonly facultyByCourseId: ReadonlyMap<Uuid, Uuid>;
  readonly totalAvailableCredits: number;
  readonly totalExpectedEnrollment: number;
}

export interface CbcsModelCompletenessResult {
  readonly isComplete: boolean;
  readonly issues: readonly CbcsModelIssue[];
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Rounds credit totals to 2 decimal places to prevent IEEE-754 floating-point drift.
 */
export function roundCredits(value: number): number {
  return Math.round(value * 100) / 100;
}

export function isDecimalCredit(value: number): boolean {
  return Math.abs(value - Math.trunc(value)) > Number.EPSILON;
}

/**
 * Computes total planned credits for a set of placements against the course catalogue.
 */
export function computePlannedCredits(
  placements: readonly CoursePlacement[],
  courseById: ReadonlyMap<Uuid, CourseCatalogItem>
): number {
  let total = 0;
  for (const placement of placements) {
    const course = courseById.get(placement.courseId);
    if (course) {
      total += course.credits;
    }
  }
  return roundCredits(total);
}

/**
 * Deterministically builds a normalized CBCS course planner model from the shared input payload.
 */
export function buildCbcsPlannerModel(
  input: CoursePlannerInputPayload,
  context: CbcsExtendedContext = {}
): CbcsPlannerModel {
  const courses = [...input.courses].sort(
    (a, b) => a.code.localeCompare(b.code) || a.id.localeCompare(b.id)
  );
  const rooms = sortRoomsDeterministically(input.rooms);
  const timeSlots = sortTimeSlotsDeterministically(input.timeSlots);

  const courseById = new Map<Uuid, CourseCatalogItem>();
  const courseByCode = new Map<string, CourseCatalogItem>();
  for (const course of courses) {
    courseById.set(course.id, course);
    if (!courseByCode.has(course.code)) {
      courseByCode.set(course.code, course);
    }
  }

  const roomById = new Map<Uuid, RoomResource>();
  for (const room of rooms) {
    roomById.set(room.id, room);
  }

  const slotById = new Map<Uuid, TimeSlot>();
  for (const slot of timeSlots) {
    slotById.set(slot.id, slot);
  }

  const compatibleRoomIdsByCourseId = new Map<Uuid, readonly Uuid[]>();
  let totalAvailableCredits = 0;
  let totalExpectedEnrollment = 0;
  for (const course of courses) {
    const compatible = findCompatibleRooms(
      rooms,
      course.expectedEnrollment,
      course.requiredCapabilities
    );
    compatibleRoomIdsByCourseId.set(
      course.id,
      compatible.map((room) => room.id)
    );
    totalAvailableCredits += course.credits;
    totalExpectedEnrollment += course.expectedEnrollment;
  }

  const prerequisitesByCourseCode = new Map<string, readonly string[]>();
  if (context.prerequisites) {
    const sortedRules = [...context.prerequisites].sort((a, b) =>
      a.courseCode.localeCompare(b.courseCode)
    );
    for (const rule of sortedRules) {
      const uniqueReqs = [...new Set(rule.requiresCourseCodes)].sort((a, b) => a.localeCompare(b));
      prerequisitesByCourseCode.set(rule.courseCode, uniqueReqs);
    }
  }

  const studentSelections = context.studentSelections
    ? [...context.studentSelections]
        .map((sel) => ({
          studentId: sel.studentId,
          selectedCourseCodes: [...new Set(sel.selectedCourseCodes)].sort((a, b) =>
            a.localeCompare(b)
          ),
        }))
        .sort((a, b) => a.studentId.localeCompare(b.studentId))
    : [];

  const facultyByCourseId = new Map<Uuid, Uuid>();
  if (context.facultyByCourseId) {
    const entries = Object.entries(context.facultyByCourseId).sort(([a], [b]) =>
      a.localeCompare(b)
    );
    for (const [courseId, facultyId] of entries) {
      facultyByCourseId.set(courseId, facultyId);
    }
  }

  return {
    academicTerm: input.academicTerm.trim(),
    creditPolicy: input.creditPolicy,
    courses,
    rooms,
    timeSlots,
    courseById,
    courseByCode,
    roomById,
    slotById,
    compatibleRoomIdsByCourseId,
    prerequisitesByCourseCode,
    studentSelections,
    facultyByCourseId,
    totalAvailableCredits: roundCredits(totalAvailableCredits),
    totalExpectedEnrollment,
  };
}

/**
 * Detects circular dependencies in the prerequisite graph using deterministic DFS.
 */
export function detectPrerequisiteCycles(
  prerequisitesByCourseCode: ReadonlyMap<string, readonly string[]>
): readonly (readonly string[])[] {
  const state = new Map<string, "visiting" | "visited">();
  const stack: string[] = [];
  const cycles: string[][] = [];
  const seenSignatures = new Set<string>();

  const nodes = [...prerequisitesByCourseCode.keys()].sort((a, b) => a.localeCompare(b));

  function visit(node: string): void {
    state.set(node, "visiting");
    stack.push(node);

    const neighbors = prerequisitesByCourseCode.get(node) ?? [];
    for (const next of neighbors) {
      const nextState = state.get(next);
      if (nextState === "visiting") {
        const idx = stack.indexOf(next);
        if (idx >= 0) {
          const cycle = [...stack.slice(idx), next];
          const signature = cycle.join("->");
          if (!seenSignatures.has(signature)) {
            seenSignatures.add(signature);
            cycles.push(cycle);
          }
        }
      } else if (!nextState && prerequisitesByCourseCode.has(next)) {
        visit(next);
      }
    }

    stack.pop();
    state.set(node, "visited");
  }

  for (const node of nodes) {
    if (!state.has(node)) {
      visit(node);
    }
  }

  return cycles;
}

/**
 * Checks input completeness, duplicate IDs, credit policy bounds, room compatibility,
 * prerequisite integrity, and student selections before solving.
 */
export function validateCbcsModelCompleteness(
  input: CoursePlannerInputPayload,
  context: CbcsExtendedContext = {}
): CbcsModelCompletenessResult {
  const issues: CbcsModelIssue[] = [];

  if (!input.academicTerm.trim()) {
    issues.push({
      code: "MISSING_ACADEMIC_TERM",
      message: "Academic term label is required.",
      entityRefs: [],
      relatedCodes: [],
    });
  }

  if (input.courses.length === 0) {
    issues.push({
      code: "EMPTY_COURSES",
      message: "At least one course is required in the CBCS course planner dataset.",
      entityRefs: [],
      relatedCodes: [],
    });
  }

  if (input.rooms.length === 0) {
    issues.push({
      code: "EMPTY_ROOMS",
      message: "At least one room resource is required.",
      entityRefs: [],
      relatedCodes: [],
    });
  }

  if (input.timeSlots.length === 0) {
    issues.push({
      code: "EMPTY_TIME_SLOTS",
      message: "At least one time slot is required.",
      entityRefs: [],
      relatedCodes: [],
    });
  }

  const seenCourseIds = new Set<Uuid>();
  for (const course of input.courses) {
    if (seenCourseIds.has(course.id)) {
      issues.push({
        code: "DUPLICATE_COURSE_ID",
        message: `Duplicate course ID "${course.id}" (${course.code}).`,
        entityRefs: [course.id],
        relatedCodes: [course.code],
      });
    }
    seenCourseIds.add(course.id);
  }

  const seenRoomIds = new Set<Uuid>();
  for (const room of input.rooms) {
    if (seenRoomIds.has(room.id)) {
      issues.push({
        code: "DUPLICATE_ROOM_ID",
        message: `Duplicate room ID "${room.id}" (${room.code}).`,
        entityRefs: [room.id],
        relatedCodes: [room.code],
      });
    }
    seenRoomIds.add(room.id);
  }

  const seenSlotIds = new Set<Uuid>();
  for (const slot of input.timeSlots) {
    if (seenSlotIds.has(slot.id)) {
      issues.push({
        code: "DUPLICATE_SLOT_ID",
        message: `Duplicate time slot ID "${slot.id}" (${slot.code}).`,
        entityRefs: [slot.id],
        relatedCodes: [slot.code],
      });
    }
    seenSlotIds.add(slot.id);
  }

  if (
    input.creditPolicy.minCredits < 0 ||
    input.creditPolicy.maxCredits < 0 ||
    input.creditPolicy.minCredits > input.creditPolicy.maxCredits
  ) {
    issues.push({
      code: "INVALID_CREDIT_POLICY",
      message: `Credit policy bounds [${input.creditPolicy.minCredits}, ${input.creditPolicy.maxCredits}] are invalid.`,
      entityRefs: [],
      relatedCodes: [],
    });
  }

  const model = buildCbcsPlannerModel(input, context);

  for (const course of model.courses) {
    if (!model.creditPolicy.allowDecimalCredits && isDecimalCredit(course.credits)) {
      issues.push({
        code: "DECIMAL_CREDIT_DISALLOWED",
        message: `Course ${course.code} has fractional credits (${course.credits}) while allowDecimalCredits is false.`,
        entityRefs: [course.id],
        relatedCodes: [course.code],
      });
    }

    if (model.rooms.length > 0) {
      const compatible = model.compatibleRoomIdsByCourseId.get(course.id) ?? [];
      if (compatible.length === 0) {
        issues.push({
          code: "NO_COMPATIBLE_ROOM",
          message: `Course ${course.code} (enrollment ${course.expectedEnrollment}) has no compatible room.`,
          entityRefs: [course.id],
          relatedCodes: [course.code],
        });
      }
    }
  }

  if (model.courses.length > 0 && model.totalAvailableCredits < model.creditPolicy.minCredits) {
    issues.push({
      code: "INSUFFICIENT_AVAILABLE_CREDITS",
      message: `Total available credits (${model.totalAvailableCredits}) is below policy minimum (${model.creditPolicy.minCredits}).`,
      entityRefs: [],
      relatedCodes: [],
    });
  }

  // Prerequisite reference & cycle checks
  for (const [courseCode, reqs] of model.prerequisitesByCourseCode.entries()) {
    for (const req of reqs) {
      if (!model.courseByCode.has(req)) {
        issues.push({
          code: "UNKNOWN_PREREQUISITE",
          message: `Course ${courseCode} declares unknown prerequisite ${req}.`,
          entityRefs: [],
          relatedCodes: [courseCode, req],
        });
      }
    }
  }

  for (const cycle of detectPrerequisiteCycles(model.prerequisitesByCourseCode)) {
    issues.push({
      code: "PREREQUISITE_CYCLE",
      message: `Circular prerequisite dependency detected: ${cycle.join(" -> ")}.`,
      entityRefs: [],
      relatedCodes: cycle,
    });
  }

  // Student selection checks
  for (const selection of model.studentSelections) {
    for (const courseCode of selection.selectedCourseCodes) {
      if (!model.courseByCode.has(courseCode)) {
        issues.push({
          code: "UNKNOWN_SELECTED_COURSE",
          message: `Student selection references unknown course code ${courseCode}.`,
          entityRefs: [selection.studentId],
          relatedCodes: [courseCode],
        });
      }
    }
  }

  issues.sort((a, b) => a.code.localeCompare(b.code) || a.message.localeCompare(b.message));

  return {
    isComplete: issues.length === 0,
    issues,
  };
}

/* -------------------------------------------------------------------------- */
/* Synthetic Demo Fixture Builders (for tests & solver benchmarks)            */
/* -------------------------------------------------------------------------- */

export function createSampleCbcsInput(): CoursePlannerInputPayload {
  return {
    workflowKind: "course-planner",
    academicTerm: "Fall 2026",
    creditPolicy: {
      minCredits: 12,
      maxCredits: 22,
      allowDecimalCredits: false,
    },
    courses: [
      {
        id: deterministicUuid("demo-course", "CS101"),
        code: "CS101",
        title: "Programming Fundamentals",
        credits: 4,
        departmentCode: "CS",
        category: "CORE",
        expectedEnrollment: 55,
        requiredCapabilities: ["projector"],
      },
      {
        id: deterministicUuid("demo-course", "CS201"),
        code: "CS201",
        title: "Data Structures & Algorithms",
        credits: 4,
        departmentCode: "CS",
        category: "CORE",
        expectedEnrollment: 50,
        requiredCapabilities: ["projector"],
      },
      {
        id: deterministicUuid("demo-course", "CS202L"),
        code: "CS202L",
        title: "Systems Programming Lab",
        credits: 2,
        departmentCode: "CS",
        category: "LAB",
        expectedEnrollment: 30,
        requiredCapabilities: ["lab", "computers"],
      },
      {
        id: deterministicUuid("demo-course", "MA102"),
        code: "MA102",
        title: "Linear Algebra",
        credits: 3,
        departmentCode: "MATH",
        category: "CORE",
        expectedEnrollment: 60,
        requiredCapabilities: ["whiteboard"],
      },
      {
        id: deterministicUuid("demo-course", "HS104"),
        code: "HS104",
        title: "Technical Communication",
        credits: 2,
        departmentCode: "HUM",
        category: "ABILITY",
        expectedEnrollment: 40,
        requiredCapabilities: [],
      },
    ],
    rooms: [
      {
        id: deterministicUuid("demo-room", "LH-101"),
        code: "LH-101",
        name: "Lecture Hall 101",
        building: "Academic Block A",
        capacity: 70,
        capabilities: ["projector", "whiteboard", "audio"],
      },
      {
        id: deterministicUuid("demo-room", "LH-102"),
        code: "LH-102",
        name: "Lecture Hall 102",
        building: "Academic Block A",
        capacity: 50,
        capabilities: ["projector", "whiteboard"],
      },
      {
        id: deterministicUuid("demo-room", "LAB-201"),
        code: "LAB-201",
        name: "Computing Lab 201",
        building: "Tech Block B",
        capacity: 36,
        capabilities: ["lab", "computers", "projector"],
      },
    ],
    timeSlots: [
      {
        id: deterministicUuid("demo-slot", "MON-0900"),
        code: "MON-1",
        day: "MON",
        startTime: "09:00",
        endTime: "10:00",
        label: "Monday 09:00–10:00",
      },
      {
        id: deterministicUuid("demo-slot", "MON-1000"),
        code: "MON-2",
        day: "MON",
        startTime: "10:00",
        endTime: "11:00",
        label: "Monday 10:00–11:00",
      },
      {
        id: deterministicUuid("demo-slot", "TUE-0900"),
        code: "TUE-1",
        day: "TUE",
        startTime: "09:00",
        endTime: "10:00",
        label: "Tuesday 09:00–10:00",
      },
      {
        id: deterministicUuid("demo-slot", "WED-1100"),
        code: "WED-1",
        day: "WED",
        startTime: "11:00",
        endTime: "12:00",
        label: "Wednesday 11:00–12:00",
      },
      {
        id: deterministicUuid("demo-slot", "THU-1400"),
        code: "THU-1",
        day: "THU",
        startTime: "14:00",
        endTime: "15:00",
        label: "Thursday 14:00–15:00",
      },
    ],
  };
}
