import {
  courseCatalogItemSchema,
  coursePlannerInputSchema,
  examCandidateSchema,
  examRoomSchema,
  examSeatingInputSchema,
  facultyMemberSchema,
  roomResourceSchema,
  SCHEMA_LIMITS,
  studentArrangementInputSchema,
  studentRosterEntrySchema,
  teacherScheduleInputSchema,
  teachingRequirementSchema,
  timeSlotSchema,
} from "../schemas/index.ts";
import type {
  CourseCatalogItem,
  CoursePlannerInputPayload,
  ExamCandidate,
  ExamRoom,
  ExamSeat,
  ExamSeatingInputPayload,
  FacultyMember,
  RoomResource,
  StudentArrangementInputPayload,
  StudentRosterEntry,
  TeacherScheduleInputPayload,
  TeachingRequirement,
  TimeSlot,
  Uuid,
  WorkflowInputPayload,
  WorkflowKind,
} from "../types/index.ts";
import type { z } from "zod";

export interface EntityValidationResult<T> {
  ok: boolean;
  data?: T;
  fieldErrors: Record<string, string>;
  formError?: string;
}

export function createClientUuid(): Uuid {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  const hex = "0123456789abcdef";
  const pick = (len: number) =>
    Array.from({ length: len }, () => hex[Math.floor(Math.random() * 16)]).join("");
  return `${pick(8)}-${pick(4)}-4${pick(3)}-8${pick(3)}-${pick(12)}`;
}

export function createEmptyWorkflowInput(workflowKind: WorkflowKind): WorkflowInputPayload {
  switch (workflowKind) {
    case "course-planner":
      return {
        workflowKind: "course-planner",
        academicTerm: "Autumn 2026",
        creditPolicy: {
          minCredits: 12,
          maxCredits: 24,
          allowDecimalCredits: false,
        },
        courses: [],
        rooms: [],
        timeSlots: [],
      };
    case "student-arrangement":
      return {
        workflowKind: "student-arrangement",
        cohortLabel: "BTech-2026",
        policy: {
          minSize: 3,
          maxSize: 4,
          allowRemainderTeam: true,
          requiredSkillsPerTeam: [],
          enableSensitiveBalanceRules: false,
        },
        students: [],
      };
    case "exam-seating":
      return {
        workflowKind: "exam-seating",
        session: {
          id: createClientUuid(),
          code: "MID-2026",
          title: "Mid-Semester Examination",
          examDate: "2026-10-15",
          startTime: "09:30",
          endTime: "12:30",
        },
        policy: {
          enforceCohortAlternation: true,
          enforceCourseSeparation: true,
          minimumSeatGap: 1,
        },
        candidates: [],
        rooms: [],
      };
    case "teacher-schedule":
      return {
        workflowKind: "teacher-schedule",
        academicTerm: "Autumn 2026",
        faculty: [],
        requirements: [],
        rooms: [],
        timeSlots: [],
      };
  }
}

export function buildExamSeatsForDimensions(
  roomId: Uuid,
  rows: number,
  columns: number
): ExamSeat[] {
  const seats: ExamSeat[] = [];
  const total = Math.min(rows * columns, SCHEMA_LIMITS.maxSeatsPerRoom);
  let created = 0;

  for (let r = 1; r <= rows && created < total; r += 1) {
    const rowLetter = String.fromCharCode(64 + ((r - 1) % 26) + 1);
    for (let c = 1; c <= columns && created < total; c += 1) {
      seats.push({
        id: createClientUuid(),
        roomId,
        label: `${rowLetter}${c}`,
        row: r,
        column: c,
        isBlocked: false,
        isAccessible: r === 1 && c === 1,
      });
      created += 1;
    }
  }

  return seats;
}

function mapZodResult<T>(schema: z.ZodType<T>, candidate: unknown): EntityValidationResult<T> {
  const parsed = schema.safeParse(candidate);
  if (parsed.success) {
    return {
      ok: true,
      data: parsed.data,
      fieldErrors: {},
    };
  }

  const fieldErrors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join(".") : "_form";
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }

  return {
    ok: false,
    fieldErrors,
    formError: parsed.error.issues[0]?.message ?? "Please review the highlighted fields.",
  };
}

export function validateCourseEntity(
  candidate: CourseCatalogItem
): EntityValidationResult<CourseCatalogItem> {
  return mapZodResult(courseCatalogItemSchema, candidate);
}

export function validateRoomEntity(candidate: RoomResource): EntityValidationResult<RoomResource> {
  return mapZodResult(roomResourceSchema, candidate);
}

export function validateTimeSlotEntity(candidate: TimeSlot): EntityValidationResult<TimeSlot> {
  return mapZodResult(timeSlotSchema, candidate);
}

export function validateStudentEntity(
  candidate: StudentRosterEntry
): EntityValidationResult<StudentRosterEntry> {
  return mapZodResult(studentRosterEntrySchema, candidate);
}

export function validateExamCandidateEntity(
  candidate: ExamCandidate
): EntityValidationResult<ExamCandidate> {
  return mapZodResult(examCandidateSchema, candidate);
}

export function validateExamRoomEntity(candidate: ExamRoom): EntityValidationResult<ExamRoom> {
  return mapZodResult(examRoomSchema, candidate);
}

export function validateFacultyEntity(
  candidate: FacultyMember
): EntityValidationResult<FacultyMember> {
  return mapZodResult(facultyMemberSchema, candidate);
}

export function validateTeachingRequirementEntity(
  candidate: TeachingRequirement
): EntityValidationResult<TeachingRequirement> {
  return mapZodResult(teachingRequirementSchema, candidate);
}

export function validateFullWorkflowInput(
  payload: WorkflowInputPayload
): EntityValidationResult<WorkflowInputPayload> {
  switch (payload.workflowKind) {
    case "course-planner": {
      const schemaResult = mapZodResult(coursePlannerInputSchema, payload);
      if (!schemaResult.ok) {
        return schemaResult;
      }
      if (
        payload.courses.length === 0 ||
        payload.rooms.length === 0 ||
        payload.timeSlots.length === 0
      ) {
        return {
          ok: false,
          fieldErrors: {},
          formError:
            "Course Planner requires at least 1 course, 1 room, and 1 time slot before saving.",
        };
      }
      return schemaResult;
    }
    case "student-arrangement": {
      const schemaResult = mapZodResult(studentArrangementInputSchema, payload);
      if (!schemaResult.ok) {
        return schemaResult;
      }
      if (payload.students.length === 0) {
        return {
          ok: false,
          fieldErrors: {},
          formError: "Student Arrangement requires at least 1 student entry before saving.",
        };
      }
      return schemaResult;
    }
    case "exam-seating": {
      const schemaResult = mapZodResult(examSeatingInputSchema, payload);
      if (!schemaResult.ok) {
        return schemaResult;
      }
      if (payload.candidates.length === 0 || payload.rooms.length === 0) {
        return {
          ok: false,
          fieldErrors: {},
          formError: "Exam Seating requires at least 1 candidate and 1 exam room before saving.",
        };
      }
      return schemaResult;
    }
    case "teacher-schedule": {
      const schemaResult = mapZodResult(teacherScheduleInputSchema, payload);
      if (!schemaResult.ok) {
        return schemaResult;
      }
      if (
        payload.faculty.length === 0 ||
        payload.requirements.length === 0 ||
        payload.rooms.length === 0 ||
        payload.timeSlots.length === 0
      ) {
        return {
          ok: false,
          fieldErrors: {},
          formError:
            "Teacher Schedule requires at least 1 faculty member, 1 teaching requirement, 1 room, and 1 time slot.",
        };
      }
      return schemaResult;
    }
  }
}

export type {
  CoursePlannerInputPayload,
  ExamSeatingInputPayload,
  StudentArrangementInputPayload,
  TeacherScheduleInputPayload,
};
