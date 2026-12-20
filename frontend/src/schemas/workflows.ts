/**
 * Runtime Zod schemas for all four ZeroForm AI workflow input and output payloads (CP-23).
 */

import { z } from "zod";
import {
  SCHEMA_LIMITS,
  boundedString,
  isoDateSchema,
  isoTimestampSchema,
  time24hSchema,
  timeMinutes,
  uuidSchema,
} from "./common.ts";

export const dayOfWeekSchema = z.enum(["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]);

export const timeSlotSchema = z
  .strictObject({
    id: uuidSchema,
    code: boundedString(1, SCHEMA_LIMITS.codeMax),
    day: dayOfWeekSchema,
    startTime: time24hSchema,
    endTime: time24hSchema,
    label: boundedString(1, SCHEMA_LIMITS.nameMax),
  })
  .refine((slot) => timeMinutes(slot.startTime) < timeMinutes(slot.endTime), {
    message: "startTime must be earlier than endTime",
    path: ["endTime"],
  });

export const roomResourceSchema = z.strictObject({
  id: uuidSchema,
  code: boundedString(1, SCHEMA_LIMITS.codeMax),
  name: boundedString(1, SCHEMA_LIMITS.nameMax),
  building: boundedString(1, SCHEMA_LIMITS.nameMax).optional(),
  capacity: z.number().int().min(1).max(SCHEMA_LIMITS.maxRoomCapacity),
  capabilities: z.array(boundedString(1, 64)).max(50),
});

/* -------------------------------------------------------------------------- */
/* 1. CBCS Course Planner                                                     */
/* -------------------------------------------------------------------------- */

export const courseCategorySchema = z.enum(["CORE", "ELECTIVE", "LAB", "ABILITY", "SKILL"]);

export const courseCatalogItemSchema = z.strictObject({
  id: uuidSchema,
  code: boundedString(1, SCHEMA_LIMITS.codeMax),
  title: boundedString(1, SCHEMA_LIMITS.titleMax),
  credits: z.number().min(0).max(24),
  departmentCode: boundedString(1, SCHEMA_LIMITS.codeMax),
  category: courseCategorySchema,
  expectedEnrollment: z.number().int().min(0).max(5000),
  requiredCapabilities: z.array(boundedString(1, 64)).max(30),
  allowDuplicateEnrollment: z.boolean().optional(),
});

export const creditPolicyBoundsSchema = z
  .strictObject({
    minCredits: z.number().min(0).max(60),
    maxCredits: z.number().min(0).max(60),
    allowDecimalCredits: z.boolean(),
  })
  .refine((policy) => policy.minCredits <= policy.maxCredits, {
    message: "minCredits cannot exceed maxCredits",
    path: ["maxCredits"],
  });

export const coursePlannerInputSchema = z
  .strictObject({
    workflowKind: z.literal("course-planner"),
    academicTerm: boundedString(1, 64),
    creditPolicy: creditPolicyBoundsSchema,
    courses: z.array(courseCatalogItemSchema).max(SCHEMA_LIMITS.maxCourses),
    rooms: z.array(roomResourceSchema).max(SCHEMA_LIMITS.maxRooms),
    timeSlots: z.array(timeSlotSchema).max(SCHEMA_LIMITS.maxTimeSlots),
  })
  .refine(
    (payload) =>
      payload.creditPolicy.allowDecimalCredits ||
      payload.courses.every((course) => Number.isInteger(course.credits)),
    {
      message: "Decimal course credits are disallowed by creditPolicy",
      path: ["courses"],
    }
  );

export const coursePlacementSchema = z.strictObject({
  assignmentId: uuidSchema,
  courseId: uuidSchema,
  courseCode: boundedString(1, SCHEMA_LIMITS.codeMax),
  section: boundedString(1, 24),
  roomId: uuidSchema,
  slotId: uuidSchema,
  enrolledCount: z.number().int().min(0).max(5000),
  isLocked: z.boolean(),
});

export const coursePlannerOutputSchema = z.strictObject({
  workflowKind: z.literal("course-planner"),
  totalCreditsPlanned: z.number().min(0).max(500),
  placements: z.array(coursePlacementSchema).max(SCHEMA_LIMITS.maxCourses * 4),
  unplacedCourseIds: z.array(uuidSchema).max(SCHEMA_LIMITS.maxCourses),
});

/* -------------------------------------------------------------------------- */
/* 2. Student Arrangement                                                     */
/* -------------------------------------------------------------------------- */

export const studentRosterEntrySchema = z
  .strictObject({
    id: uuidSchema,
    studentNumber: boundedString(1, SCHEMA_LIMITS.codeMax),
    displayName: boundedString(1, SCHEMA_LIMITS.nameMax),
    cohort: boundedString(1, 64),
    departmentCode: boundedString(1, SCHEMA_LIMITS.codeMax),
    verifiedSkills: z.array(boundedString(1, 64)).max(50),
    isExcluded: z.boolean().optional(),
    exclusionReason: boundedString(1, SCHEMA_LIMITS.reasonMax).optional(),
  })
  .refine((entry) => !entry.isExcluded || Boolean(entry.exclusionReason), {
    message: "Excluded students require an exclusionReason",
    path: ["exclusionReason"],
  });

export const teamSizePolicySchema = z
  .strictObject({
    minSize: z.number().int().min(1).max(100),
    maxSize: z.number().int().min(1).max(100),
    allowRemainderTeam: z.boolean(),
    requiredSkillsPerTeam: z.array(boundedString(1, 64)).max(50),
    enableSensitiveBalanceRules: z.boolean(),
  })
  .refine((policy) => policy.minSize <= policy.maxSize, {
    message: "minSize cannot exceed maxSize",
    path: ["maxSize"],
  });

export const studentArrangementInputSchema = z.strictObject({
  workflowKind: z.literal("student-arrangement"),
  cohortLabel: boundedString(1, 120),
  policy: teamSizePolicySchema,
  students: z.array(studentRosterEntrySchema).max(SCHEMA_LIMITS.maxStudents),
});

export const studentTeamPodSchema = z.strictObject({
  teamId: uuidSchema,
  teamLabel: boundedString(1, 64),
  memberStudentIds: z.array(uuidSchema).max(100),
  coveredSkills: z.array(boundedString(1, 64)).max(50),
  missingSkills: z.array(boundedString(1, 64)).max(50),
  isLocked: z.boolean(),
});

export const studentArrangementOutputSchema = z.strictObject({
  workflowKind: z.literal("student-arrangement"),
  teams: z.array(studentTeamPodSchema).max(SCHEMA_LIMITS.maxStudents),
  unassignedStudentIds: z.array(uuidSchema).max(SCHEMA_LIMITS.maxStudents),
});

/* -------------------------------------------------------------------------- */
/* 3. Exam Seating Arrangement                                                */
/* -------------------------------------------------------------------------- */

export const examSessionSchema = z
  .strictObject({
    id: uuidSchema,
    code: boundedString(1, SCHEMA_LIMITS.codeMax),
    title: boundedString(1, SCHEMA_LIMITS.titleMax),
    examDate: isoDateSchema,
    startTime: time24hSchema,
    endTime: time24hSchema,
  })
  .refine((session) => timeMinutes(session.startTime) < timeMinutes(session.endTime), {
    message: "Exam startTime must be earlier than endTime",
    path: ["endTime"],
  });

export const examCandidateSchema = z
  .strictObject({
    id: uuidSchema,
    candidateNumber: boundedString(1, SCHEMA_LIMITS.codeMax),
    displayName: boundedString(1, SCHEMA_LIMITS.nameMax),
    cohort: boundedString(1, 64),
    courseCode: boundedString(1, SCHEMA_LIMITS.codeMax),
    requiresAccessibleSeat: z.boolean().optional(),
    isExcluded: z.boolean().optional(),
    exclusionReason: boundedString(1, SCHEMA_LIMITS.reasonMax).optional(),
  })
  .refine((candidate) => !candidate.isExcluded || Boolean(candidate.exclusionReason), {
    message: "Excluded candidates require an exclusionReason",
    path: ["exclusionReason"],
  });

export const examSeatSchema = z.strictObject({
  id: uuidSchema,
  roomId: uuidSchema,
  label: boundedString(1, 32),
  row: z.number().int().min(1).max(SCHEMA_LIMITS.maxRoomRows),
  column: z.number().int().min(1).max(SCHEMA_LIMITS.maxRoomColumns),
  isBlocked: z.boolean(),
  isAccessible: z.boolean().optional(),
});

export const examRoomSchema = z
  .strictObject({
    id: uuidSchema,
    code: boundedString(1, SCHEMA_LIMITS.codeMax),
    name: boundedString(1, SCHEMA_LIMITS.nameMax),
    rows: z.number().int().min(1).max(SCHEMA_LIMITS.maxRoomRows),
    columns: z.number().int().min(1).max(SCHEMA_LIMITS.maxRoomColumns),
    seats: z.array(examSeatSchema).max(SCHEMA_LIMITS.maxSeatsPerRoom),
  })
  .refine((room) => room.seats.length <= room.rows * room.columns, {
    message: "seats count cannot exceed rows * columns",
    path: ["seats"],
  });

export const examSeatingPolicySchema = z.strictObject({
  enforceCohortAlternation: z.boolean(),
  enforceCourseSeparation: z.boolean(),
  minimumSeatGap: z.number().int().min(0).max(10),
});

export const examSeatingInputSchema = z.strictObject({
  workflowKind: z.literal("exam-seating"),
  session: examSessionSchema,
  policy: examSeatingPolicySchema,
  candidates: z.array(examCandidateSchema).max(SCHEMA_LIMITS.maxCandidates),
  rooms: z.array(examRoomSchema).max(SCHEMA_LIMITS.maxRooms),
});

export const examSeatAllocationSchema = z.strictObject({
  assignmentId: uuidSchema,
  candidateId: uuidSchema,
  candidateNumber: boundedString(1, SCHEMA_LIMITS.codeMax),
  roomId: uuidSchema,
  seatId: uuidSchema,
  seatLabel: boundedString(1, 32),
  isLocked: z.boolean(),
});

export const examSeatingOutputSchema = z.strictObject({
  workflowKind: z.literal("exam-seating"),
  allocations: z.array(examSeatAllocationSchema).max(SCHEMA_LIMITS.maxCandidates),
  unseatedCandidateIds: z.array(uuidSchema).max(SCHEMA_LIMITS.maxCandidates),
});

/* -------------------------------------------------------------------------- */
/* 4. Teacher Class Schedule                                                  */
/* -------------------------------------------------------------------------- */

export const availabilityWindowSchema = z.strictObject({
  day: dayOfWeekSchema,
  slotIds: z.array(uuidSchema).max(SCHEMA_LIMITS.maxTimeSlots),
});

export const facultyMemberSchema = z
  .strictObject({
    id: uuidSchema,
    facultyCode: boundedString(1, SCHEMA_LIMITS.codeMax),
    displayName: boundedString(1, SCHEMA_LIMITS.nameMax),
    departmentCode: boundedString(1, SCHEMA_LIMITS.codeMax),
    minWeeklyHours: z.number().min(0).max(60),
    maxWeeklyHours: z.number().min(0).max(60),
    maxConsecutiveHours: z.number().int().min(1).max(12),
    availableWindows: z.array(availabilityWindowSchema).max(7),
  })
  .refine((faculty) => faculty.minWeeklyHours <= faculty.maxWeeklyHours, {
    message: "minWeeklyHours cannot exceed maxWeeklyHours",
    path: ["maxWeeklyHours"],
  });

export const teachingRequirementSchema = z.strictObject({
  id: uuidSchema,
  courseCode: boundedString(1, SCHEMA_LIMITS.codeMax),
  classGroup: boundedString(1, 64),
  facultyId: uuidSchema,
  sessionsPerWeek: z.number().int().min(1).max(20),
  requiredCapabilities: z.array(boundedString(1, 64)).max(30),
  classSize: z.number().int().min(1).max(2000),
});

export const teacherScheduleInputSchema = z.strictObject({
  workflowKind: z.literal("teacher-schedule"),
  academicTerm: boundedString(1, 64),
  faculty: z.array(facultyMemberSchema).max(SCHEMA_LIMITS.maxFaculty),
  requirements: z.array(teachingRequirementSchema).max(SCHEMA_LIMITS.maxRequirements),
  rooms: z.array(roomResourceSchema).max(SCHEMA_LIMITS.maxRooms),
  timeSlots: z.array(timeSlotSchema).max(SCHEMA_LIMITS.maxTimeSlots),
});

export const teachingAssignmentSchema = z.strictObject({
  assignmentId: uuidSchema,
  requirementId: uuidSchema,
  facultyId: uuidSchema,
  courseCode: boundedString(1, SCHEMA_LIMITS.codeMax),
  classGroup: boundedString(1, 64),
  roomId: uuidSchema,
  slotId: uuidSchema,
  isLocked: z.boolean(),
});

export const teacherScheduleOutputSchema = z.strictObject({
  workflowKind: z.literal("teacher-schedule"),
  assignments: z.array(teachingAssignmentSchema).max(SCHEMA_LIMITS.maxRequirements * 10),
  unscheduledRequirementIds: z.array(uuidSchema).max(SCHEMA_LIMITS.maxRequirements),
  generatedAt: isoTimestampSchema.optional(),
});

/* -------------------------------------------------------------------------- */
/* Discriminated Unions                                                       */
/* -------------------------------------------------------------------------- */

export const workflowInputPayloadSchema = z.discriminatedUnion("workflowKind", [
  coursePlannerInputSchema,
  studentArrangementInputSchema,
  examSeatingInputSchema,
  teacherScheduleInputSchema,
]);

export const workflowOutputPayloadSchema = z.discriminatedUnion("workflowKind", [
  coursePlannerOutputSchema,
  studentArrangementOutputSchema,
  examSeatingOutputSchema,
  teacherScheduleOutputSchema,
]);
