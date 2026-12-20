/**
 * Strongly typed workflow input and output payloads for all four ZeroForm AI workflows (CP-22).
 */

import type { IsoTimestamp, Uuid, WorkflowKind } from "./common.ts";

export type DayOfWeek = "MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN";

export interface TimeSlot {
  id: Uuid;
  code: string;
  day: DayOfWeek;
  startTime: string;
  endTime: string;
  label: string;
}

export interface RoomResource {
  id: Uuid;
  code: string;
  name: string;
  building?: string;
  capacity: number;
  capabilities: readonly string[];
}

/* -------------------------------------------------------------------------- */
/* 1. CBCS Course Planner                                                     */
/* -------------------------------------------------------------------------- */

export type CourseCategory = "CORE" | "ELECTIVE" | "LAB" | "ABILITY" | "SKILL";

export interface CourseCatalogItem {
  id: Uuid;
  code: string;
  title: string;
  credits: number;
  departmentCode: string;
  category: CourseCategory;
  expectedEnrollment: number;
  requiredCapabilities: readonly string[];
  allowDuplicateEnrollment?: boolean;
}

export interface CreditPolicyBounds {
  minCredits: number;
  maxCredits: number;
  allowDecimalCredits: boolean;
}

export interface CoursePlannerInputPayload {
  workflowKind: "course-planner";
  academicTerm: string;
  creditPolicy: CreditPolicyBounds;
  courses: readonly CourseCatalogItem[];
  rooms: readonly RoomResource[];
  timeSlots: readonly TimeSlot[];
}

export interface CoursePlacement {
  assignmentId: Uuid;
  courseId: Uuid;
  courseCode: string;
  section: string;
  roomId: Uuid;
  slotId: Uuid;
  enrolledCount: number;
  isLocked: boolean;
}

export interface CoursePlannerOutputPayload {
  workflowKind: "course-planner";
  totalCreditsPlanned: number;
  placements: readonly CoursePlacement[];
  unplacedCourseIds: readonly Uuid[];
}

/* -------------------------------------------------------------------------- */
/* 2. Student Arrangement                                                     */
/* -------------------------------------------------------------------------- */

export interface StudentRosterEntry {
  id: Uuid;
  studentNumber: string;
  displayName: string;
  cohort: string;
  departmentCode: string;
  verifiedSkills: readonly string[];
  isExcluded?: boolean;
  exclusionReason?: string;
}

export interface TeamSizePolicy {
  minSize: number;
  maxSize: number;
  allowRemainderTeam: boolean;
  requiredSkillsPerTeam: readonly string[];
  enableSensitiveBalanceRules: boolean;
}

export interface StudentArrangementInputPayload {
  workflowKind: "student-arrangement";
  cohortLabel: string;
  policy: TeamSizePolicy;
  students: readonly StudentRosterEntry[];
}

export interface StudentTeamPod {
  teamId: Uuid;
  teamLabel: string;
  memberStudentIds: readonly Uuid[];
  coveredSkills: readonly string[];
  missingSkills: readonly string[];
  isLocked: boolean;
}

export interface StudentArrangementOutputPayload {
  workflowKind: "student-arrangement";
  teams: readonly StudentTeamPod[];
  unassignedStudentIds: readonly Uuid[];
}

/* -------------------------------------------------------------------------- */
/* 3. Exam Seating Arrangement                                                */
/* -------------------------------------------------------------------------- */

export interface ExamSession {
  id: Uuid;
  code: string;
  title: string;
  examDate: string;
  startTime: string;
  endTime: string;
}

export interface ExamCandidate {
  id: Uuid;
  candidateNumber: string;
  displayName: string;
  cohort: string;
  courseCode: string;
  requiresAccessibleSeat?: boolean;
  isExcluded?: boolean;
  exclusionReason?: string;
}

export interface ExamSeat {
  id: Uuid;
  roomId: Uuid;
  label: string;
  row: number;
  column: number;
  isBlocked: boolean;
  isAccessible?: boolean;
}

export interface ExamRoom {
  id: Uuid;
  code: string;
  name: string;
  rows: number;
  columns: number;
  seats: readonly ExamSeat[];
}

export interface ExamSeatingPolicy {
  enforceCohortAlternation: boolean;
  enforceCourseSeparation: boolean;
  minimumSeatGap: number;
}

export interface ExamSeatingInputPayload {
  workflowKind: "exam-seating";
  session: ExamSession;
  policy: ExamSeatingPolicy;
  candidates: readonly ExamCandidate[];
  rooms: readonly ExamRoom[];
}

export interface ExamSeatAllocation {
  assignmentId: Uuid;
  candidateId: Uuid;
  candidateNumber: string;
  roomId: Uuid;
  seatId: Uuid;
  seatLabel: string;
  isLocked: boolean;
}

export interface ExamSeatingOutputPayload {
  workflowKind: "exam-seating";
  allocations: readonly ExamSeatAllocation[];
  unseatedCandidateIds: readonly Uuid[];
}

/* -------------------------------------------------------------------------- */
/* 4. Teacher Class Schedule                                                  */
/* -------------------------------------------------------------------------- */

export interface AvailabilityWindow {
  day: DayOfWeek;
  slotIds: readonly Uuid[];
}

export interface FacultyMember {
  id: Uuid;
  facultyCode: string;
  displayName: string;
  departmentCode: string;
  minWeeklyHours: number;
  maxWeeklyHours: number;
  maxConsecutiveHours: number;
  availableWindows: readonly AvailabilityWindow[];
}

export interface TeachingRequirement {
  id: Uuid;
  courseCode: string;
  classGroup: string;
  facultyId: Uuid;
  sessionsPerWeek: number;
  requiredCapabilities: readonly string[];
  classSize: number;
}

export interface TeacherScheduleInputPayload {
  workflowKind: "teacher-schedule";
  academicTerm: string;
  faculty: readonly FacultyMember[];
  requirements: readonly TeachingRequirement[];
  rooms: readonly RoomResource[];
  timeSlots: readonly TimeSlot[];
}

export interface TeachingAssignment {
  assignmentId: Uuid;
  requirementId: Uuid;
  facultyId: Uuid;
  courseCode: string;
  classGroup: string;
  roomId: Uuid;
  slotId: Uuid;
  isLocked: boolean;
}

export interface TeacherScheduleOutputPayload {
  workflowKind: "teacher-schedule";
  assignments: readonly TeachingAssignment[];
  unscheduledRequirementIds: readonly Uuid[];
  generatedAt?: IsoTimestamp;
}

/* -------------------------------------------------------------------------- */
/* Discriminated Workflow Payload Unions                                      */
/* -------------------------------------------------------------------------- */

export type WorkflowInputPayload =
  | CoursePlannerInputPayload
  | StudentArrangementInputPayload
  | ExamSeatingInputPayload
  | TeacherScheduleInputPayload;

export type WorkflowOutputPayload =
  | CoursePlannerOutputPayload
  | StudentArrangementOutputPayload
  | ExamSeatingOutputPayload
  | TeacherScheduleOutputPayload;

export interface WorkflowPayloadMap {
  "course-planner": {
    input: CoursePlannerInputPayload;
    output: CoursePlannerOutputPayload;
  };
  "student-arrangement": {
    input: StudentArrangementInputPayload;
    output: StudentArrangementOutputPayload;
  };
  "exam-seating": {
    input: ExamSeatingInputPayload;
    output: ExamSeatingOutputPayload;
  };
  "teacher-schedule": {
    input: TeacherScheduleInputPayload;
    output: TeacherScheduleOutputPayload;
  };
}

export type WorkflowInputFor<TKind extends WorkflowKind> = WorkflowPayloadMap[TKind]["input"];
export type WorkflowOutputFor<TKind extends WorkflowKind> = WorkflowPayloadMap[TKind]["output"];
