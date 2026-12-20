/**
 * Teacher Class Schedule normalized domain model, workload/availability checks,
 * room compatibility indexing, and synthetic test fixtures (CP-60).
 *
 * Pure module: reuses canonical types from `@/types` and time/resource primitives
 * from `./time-resources.ts` without modifying or redefining shared contracts.
 */

import type {
  FacultyMember,
  RoomResource,
  TeacherScheduleInputPayload,
  TeachingRequirement,
  TimeSlot,
  Uuid,
} from "@/types";
import { deterministicUuid } from "./constraints.ts";
import {
  doTimeSlotsOverlap,
  findCompatibleRooms,
  sortRoomsDeterministically,
  sortTimeSlotsDeterministically,
} from "./time-resources.ts";

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export type TeacherModelIssueCode =
  | "MISSING_ACADEMIC_TERM"
  | "EMPTY_FACULTY"
  | "EMPTY_REQUIREMENTS"
  | "EMPTY_ROOMS"
  | "EMPTY_TIME_SLOTS"
  | "DUPLICATE_FACULTY_ID"
  | "DUPLICATE_FACULTY_CODE"
  | "DUPLICATE_REQUIREMENT_ID"
  | "DUPLICATE_ROOM_ID"
  | "DUPLICATE_SLOT_ID"
  | "UNKNOWN_FACULTY_REFERENCE"
  | "INVALID_WORKLOAD_BOUNDS"
  | "UNKNOWN_AVAILABILITY_SLOT"
  | "AVAILABILITY_DAY_MISMATCH"
  | "OVERLAPPING_AVAILABILITY_SLOTS"
  | "INSUFFICIENT_AVAILABILITY"
  | "EXCEEDS_MAX_WEEKLY_HOURS"
  | "NO_COMPATIBLE_ROOM";

export interface TeacherModelIssue {
  readonly code: TeacherModelIssueCode;
  readonly message: string;
  readonly entityRefs: readonly Uuid[];
}

export interface TeacherScheduleModel {
  readonly academicTerm: string;
  readonly faculty: readonly FacultyMember[];
  readonly requirements: readonly TeachingRequirement[];
  readonly rooms: readonly RoomResource[];
  readonly timeSlots: readonly TimeSlot[];
  readonly facultyById: ReadonlyMap<Uuid, FacultyMember>;
  readonly requirementById: ReadonlyMap<Uuid, TeachingRequirement>;
  readonly roomById: ReadonlyMap<Uuid, RoomResource>;
  readonly slotById: ReadonlyMap<Uuid, TimeSlot>;
  readonly availableSlotIdsByFacultyId: ReadonlyMap<Uuid, ReadonlySet<Uuid>>;
  readonly compatibleRoomIdsByRequirementId: ReadonlyMap<Uuid, readonly Uuid[]>;
  readonly requiredSessionsByFacultyId: ReadonlyMap<Uuid, number>;
}

export interface TeacherModelValidationResult {
  readonly isValid: boolean;
  readonly issues: readonly TeacherModelIssue[];
}

/* -------------------------------------------------------------------------- */
/* Model Builder & Validation                                                 */
/* -------------------------------------------------------------------------- */

export function buildTeacherScheduleModel(
  input: TeacherScheduleInputPayload
): TeacherScheduleModel {
  const faculty = [...input.faculty].sort(
    (a, b) => a.facultyCode.localeCompare(b.facultyCode) || a.id.localeCompare(b.id)
  );
  const requirements = [...input.requirements].sort(
    (a, b) =>
      a.courseCode.localeCompare(b.courseCode) ||
      a.classGroup.localeCompare(b.classGroup) ||
      a.id.localeCompare(b.id)
  );
  const rooms = sortRoomsDeterministically(input.rooms);
  const timeSlots = sortTimeSlotsDeterministically(input.timeSlots);

  const facultyById = new Map<Uuid, FacultyMember>();
  for (const member of faculty) {
    facultyById.set(member.id, member);
  }

  const requirementById = new Map<Uuid, TeachingRequirement>();
  const requiredSessionsByFacultyId = new Map<Uuid, number>();
  for (const req of requirements) {
    requirementById.set(req.id, req);
    requiredSessionsByFacultyId.set(
      req.facultyId,
      (requiredSessionsByFacultyId.get(req.facultyId) ?? 0) + req.sessionsPerWeek
    );
  }

  const roomById = new Map<Uuid, RoomResource>();
  for (const room of rooms) {
    roomById.set(room.id, room);
  }

  const slotById = new Map<Uuid, TimeSlot>();
  for (const slot of timeSlots) {
    slotById.set(slot.id, slot);
  }

  const availableSlotIdsByFacultyId = new Map<Uuid, ReadonlySet<Uuid>>();
  for (const member of faculty) {
    const slotIds = new Set<Uuid>();
    for (const window of member.availableWindows) {
      for (const slotId of window.slotIds) {
        const slot = slotById.get(slotId);
        if (slot && slot.day === window.day) {
          slotIds.add(slotId);
        }
      }
    }
    availableSlotIdsByFacultyId.set(member.id, slotIds);
  }

  const compatibleRoomIdsByRequirementId = new Map<Uuid, readonly Uuid[]>();
  for (const req of requirements) {
    const compatible = findCompatibleRooms(rooms, req.classSize, req.requiredCapabilities);
    compatibleRoomIdsByRequirementId.set(
      req.id,
      compatible.map((room) => room.id)
    );
  }

  return {
    academicTerm: input.academicTerm.trim(),
    faculty,
    requirements,
    rooms,
    timeSlots,
    facultyById,
    requirementById,
    roomById,
    slotById,
    availableSlotIdsByFacultyId,
    compatibleRoomIdsByRequirementId,
    requiredSessionsByFacultyId,
  };
}

/**
 * Validates teacher schedule model completeness, uniqueness, workload bounds,
 * availability slot references/overlaps, and room compatibility.
 */
export function validateTeacherScheduleModel(
  input: TeacherScheduleInputPayload
): TeacherModelValidationResult {
  const issues: TeacherModelIssue[] = [];

  if (!input.academicTerm.trim()) {
    issues.push({
      code: "MISSING_ACADEMIC_TERM",
      message: "Academic term label is required.",
      entityRefs: [],
    });
  }

  if (input.faculty.length === 0) {
    issues.push({
      code: "EMPTY_FACULTY",
      message: "At least one faculty member is required.",
      entityRefs: [],
    });
  }

  if (input.requirements.length === 0) {
    issues.push({
      code: "EMPTY_REQUIREMENTS",
      message: "At least one teaching requirement is required.",
      entityRefs: [],
    });
  }

  if (input.rooms.length === 0) {
    issues.push({
      code: "EMPTY_ROOMS",
      message: "At least one room resource is required.",
      entityRefs: [],
    });
  }

  if (input.timeSlots.length === 0) {
    issues.push({
      code: "EMPTY_TIME_SLOTS",
      message: "At least one time slot is required.",
      entityRefs: [],
    });
  }

  const seenFacultyIds = new Set<Uuid>();
  const seenFacultyCodes = new Set<string>();
  for (const member of input.faculty) {
    if (seenFacultyIds.has(member.id)) {
      issues.push({
        code: "DUPLICATE_FACULTY_ID",
        message: `Duplicate faculty ID "${member.id}" (${member.facultyCode}).`,
        entityRefs: [member.id],
      });
    }
    seenFacultyIds.add(member.id);

    const codeKey = member.facultyCode.trim().toLowerCase();
    if (seenFacultyCodes.has(codeKey)) {
      issues.push({
        code: "DUPLICATE_FACULTY_CODE",
        message: `Duplicate faculty code "${member.facultyCode}".`,
        entityRefs: [member.id],
      });
    }
    seenFacultyCodes.add(codeKey);

    if (
      member.minWeeklyHours < 0 ||
      member.maxWeeklyHours < 1 ||
      member.minWeeklyHours > member.maxWeeklyHours ||
      member.maxConsecutiveHours < 1
    ) {
      issues.push({
        code: "INVALID_WORKLOAD_BOUNDS",
        message: `Faculty ${member.facultyCode} has invalid workload bounds (min=${member.minWeeklyHours}, max=${member.maxWeeklyHours}, consecutive=${member.maxConsecutiveHours}).`,
        entityRefs: [member.id],
      });
    }
  }

  const seenReqIds = new Set<Uuid>();
  for (const req of input.requirements) {
    if (seenReqIds.has(req.id)) {
      issues.push({
        code: "DUPLICATE_REQUIREMENT_ID",
        message: `Duplicate teaching requirement ID "${req.id}" (${req.courseCode}).`,
        entityRefs: [req.id],
      });
    }
    seenReqIds.add(req.id);
  }

  const seenRoomIds = new Set<Uuid>();
  for (const room of input.rooms) {
    if (seenRoomIds.has(room.id)) {
      issues.push({
        code: "DUPLICATE_ROOM_ID",
        message: `Duplicate room ID "${room.id}" (${room.code}).`,
        entityRefs: [room.id],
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
      });
    }
    seenSlotIds.add(slot.id);
  }

  const model = buildTeacherScheduleModel(input);

  // Validate faculty availability windows and workload feasibility
  for (const member of model.faculty) {
    const resolvedSlots: TimeSlot[] = [];

    for (const window of member.availableWindows) {
      for (const slotId of window.slotIds) {
        const slot = model.slotById.get(slotId);
        if (!slot) {
          issues.push({
            code: "UNKNOWN_AVAILABILITY_SLOT",
            message: `Faculty ${member.facultyCode} availability references unknown slot "${slotId}".`,
            entityRefs: [member.id, slotId],
          });
          continue;
        }
        if (slot.day !== window.day) {
          issues.push({
            code: "AVAILABILITY_DAY_MISMATCH",
            message: `Faculty ${member.facultyCode} availability lists slot ${slot.code} (${slot.day}) under ${window.day}.`,
            entityRefs: [member.id, slot.id],
          });
          continue;
        }
        resolvedSlots.push(slot);
      }
    }

    // Check for overlapping slots within the faculty member's own declared availability
    for (let i = 0; i < resolvedSlots.length; i += 1) {
      const a = resolvedSlots[i];
      if (!a) {
        continue;
      }
      for (let j = i + 1; j < resolvedSlots.length; j += 1) {
        const b = resolvedSlots[j];
        if (!b || a.id === b.id) {
          continue;
        }
        if (doTimeSlotsOverlap(a, b)) {
          issues.push({
            code: "OVERLAPPING_AVAILABILITY_SLOTS",
            message: `Faculty ${member.facultyCode} has overlapping availability slots ${a.code} and ${b.code}.`,
            entityRefs: [member.id, a.id, b.id],
          });
        }
      }
    }

    const requiredSessions = model.requiredSessionsByFacultyId.get(member.id) ?? 0;
    const availableCount = model.availableSlotIdsByFacultyId.get(member.id)?.size ?? 0;

    if (requiredSessions > availableCount) {
      issues.push({
        code: "INSUFFICIENT_AVAILABILITY",
        message: `Faculty ${member.facultyCode} requires ${requiredSessions} session(s) but only has ${availableCount} available slot(s).`,
        entityRefs: [member.id],
      });
    }

    if (requiredSessions > member.maxWeeklyHours) {
      issues.push({
        code: "EXCEEDS_MAX_WEEKLY_HOURS",
        message: `Faculty ${member.facultyCode} is assigned ${requiredSessions} required session(s), exceeding maxWeeklyHours (${member.maxWeeklyHours}).`,
        entityRefs: [member.id],
      });
    }
  }

  // Validate requirement references and room compatibility
  for (const req of model.requirements) {
    if (!model.facultyById.has(req.facultyId)) {
      issues.push({
        code: "UNKNOWN_FACULTY_REFERENCE",
        message: `Requirement ${req.courseCode} (${req.classGroup}) references unknown faculty "${req.facultyId}".`,
        entityRefs: [req.id, req.facultyId],
      });
    }

    if (model.rooms.length > 0) {
      const compat = model.compatibleRoomIdsByRequirementId.get(req.id) ?? [];
      if (compat.length === 0) {
        issues.push({
          code: "NO_COMPATIBLE_ROOM",
          message: `Requirement ${req.courseCode} (${req.classGroup}, size ${req.classSize}) has no compatible room.`,
          entityRefs: [req.id],
        });
      }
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

export function createSampleTeacherScheduleInput(): TeacherScheduleInputPayload {
  const mon1 = deterministicUuid("demo-tch-slot", "MON-0900");
  const mon2 = deterministicUuid("demo-tch-slot", "MON-1000");
  const tue1 = deterministicUuid("demo-tch-slot", "TUE-0900");
  const tue2 = deterministicUuid("demo-tch-slot", "TUE-1000");
  const wed1 = deterministicUuid("demo-tch-slot", "WED-1100");
  const thu1 = deterministicUuid("demo-tch-slot", "THU-1400");

  const drSenId = deterministicUuid("demo-faculty", "FAC-SEN");
  const profDasId = deterministicUuid("demo-faculty", "FAC-DAS");

  return {
    workflowKind: "teacher-schedule",
    academicTerm: "Fall 2026",
    faculty: [
      {
        id: drSenId,
        facultyCode: "FAC-SEN",
        displayName: "Dr. Arnab Sen",
        departmentCode: "CS",
        minWeeklyHours: 2,
        maxWeeklyHours: 6,
        maxConsecutiveHours: 2,
        availableWindows: [
          { day: "MON", slotIds: [mon1, mon2] },
          { day: "TUE", slotIds: [tue1, tue2] },
          { day: "WED", slotIds: [wed1] },
        ],
      },
      {
        id: profDasId,
        facultyCode: "FAC-DAS",
        displayName: "Prof. Meera Das",
        departmentCode: "MATH",
        minWeeklyHours: 2,
        maxWeeklyHours: 6,
        maxConsecutiveHours: 2,
        availableWindows: [
          { day: "MON", slotIds: [mon1, mon2] },
          { day: "TUE", slotIds: [tue1, tue2] },
          { day: "THU", slotIds: [thu1] },
        ],
      },
    ],
    requirements: [
      {
        id: deterministicUuid("demo-req", "CS101-A"),
        courseCode: "CS101",
        classGroup: "CSE-A",
        facultyId: drSenId,
        sessionsPerWeek: 2,
        requiredCapabilities: ["projector"],
        classSize: 50,
      },
      {
        id: deterministicUuid("demo-req", "CS202L-A"),
        courseCode: "CS202L",
        classGroup: "CSE-A",
        facultyId: drSenId,
        sessionsPerWeek: 1,
        requiredCapabilities: ["lab"],
        classSize: 30,
      },
      {
        id: deterministicUuid("demo-req", "MA102-A"),
        courseCode: "MA102",
        classGroup: "CSE-A",
        facultyId: profDasId,
        sessionsPerWeek: 2,
        requiredCapabilities: ["whiteboard"],
        classSize: 55,
      },
    ],
    rooms: [
      {
        id: deterministicUuid("demo-tch-room", "LH-101"),
        code: "LH-101",
        name: "Lecture Hall 101",
        capacity: 65,
        capabilities: ["projector", "whiteboard"],
      },
      {
        id: deterministicUuid("demo-tch-room", "LAB-201"),
        code: "LAB-201",
        name: "Computing Lab 201",
        capacity: 36,
        capabilities: ["lab", "projector"],
      },
    ],
    timeSlots: [
      {
        id: mon1,
        code: "MON-1",
        day: "MON",
        startTime: "09:00",
        endTime: "10:00",
        label: "Monday 09:00–10:00",
      },
      {
        id: mon2,
        code: "MON-2",
        day: "MON",
        startTime: "10:00",
        endTime: "11:00",
        label: "Monday 10:00–11:00",
      },
      {
        id: tue1,
        code: "TUE-1",
        day: "TUE",
        startTime: "09:00",
        endTime: "10:00",
        label: "Tuesday 09:00–10:00",
      },
      {
        id: tue2,
        code: "TUE-2",
        day: "TUE",
        startTime: "10:00",
        endTime: "11:00",
        label: "Tuesday 10:00–11:00",
      },
      {
        id: wed1,
        code: "WED-1",
        day: "WED",
        startTime: "11:00",
        endTime: "12:00",
        label: "Wednesday 11:00–12:00",
      },
      {
        id: thu1,
        code: "THU-1",
        day: "THU",
        startTime: "14:00",
        endTime: "15:00",
        label: "Thursday 14:00–15:00",
      },
    ],
  };
}
