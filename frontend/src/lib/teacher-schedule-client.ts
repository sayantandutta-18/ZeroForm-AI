import type {
  FacultyMember,
  RoomResource,
  TeacherScheduleInputPayload,
  TeachingAssignment,
  TimeSlot,
} from "../types/index.ts";

export interface TeacherAssignmentRow {
  assignmentId: string;
  requirementId: string;
  facultyId: string;
  facultyCode: string;
  facultyName: string;
  courseCode: string;
  classGroup: string;
  roomId: string;
  roomLabel: string;
  slotId: string;
  slotLabel: string;
  isLocked: boolean;
  hasTeacherConflict: boolean;
  hasRoomConflict: boolean;
  outsideAvailability: boolean;
}

export interface FacultyLoadSummary {
  facultyId: string;
  facultyCode: string;
  displayName: string;
  assignedSessions: number;
  minWeeklyHours: number;
  maxWeeklyHours: number;
}

export interface TeacherScheduleViewSummary {
  rows: readonly TeacherAssignmentRow[];
  facultyLoads: readonly FacultyLoadSummary[];
  teacherConflictCount: number;
  roomConflictCount: number;
  availabilityConflictCount: number;
  unscheduledCount: number;
}

export function buildTeacherScheduleView(
  inputPayload: TeacherScheduleInputPayload | null,
  assignments: readonly TeachingAssignment[],
  unscheduledIds: readonly string[]
): TeacherScheduleViewSummary {
  const facultyMap = new Map<string, FacultyMember>(
    (inputPayload?.faculty ?? []).map((f) => [f.id, f])
  );
  const roomMap = new Map<string, RoomResource>((inputPayload?.rooms ?? []).map((r) => [r.id, r]));
  const slotMap = new Map<string, TimeSlot>((inputPayload?.timeSlots ?? []).map((s) => [s.id, s]));

  const teacherSlotCounts = new Map<string, number>();
  const roomSlotCounts = new Map<string, number>();
  const sessionsPerFaculty = new Map<string, number>();

  for (const item of assignments) {
    const tKey = `${item.facultyId}::${item.slotId}`;
    const rKey = `${item.roomId}::${item.slotId}`;
    teacherSlotCounts.set(tKey, (teacherSlotCounts.get(tKey) ?? 0) + 1);
    roomSlotCounts.set(rKey, (roomSlotCounts.get(rKey) ?? 0) + 1);
    sessionsPerFaculty.set(item.facultyId, (sessionsPerFaculty.get(item.facultyId) ?? 0) + 1);
  }

  let teacherConflictCount = 0;
  let roomConflictCount = 0;
  let availabilityConflictCount = 0;

  const rows: TeacherAssignmentRow[] = assignments.map((item) => {
    const faculty = facultyMap.get(item.facultyId);
    const room = roomMap.get(item.roomId);
    const slot = slotMap.get(item.slotId);

    const hasTeacherConflict =
      (teacherSlotCounts.get(`${item.facultyId}::${item.slotId}`) ?? 0) > 1;
    const hasRoomConflict = (roomSlotCounts.get(`${item.roomId}::${item.slotId}`) ?? 0) > 1;

    let outsideAvailability = false;
    if (faculty && faculty.availableWindows.length > 0) {
      const allowedSlots = new Set(faculty.availableWindows.flatMap((w) => w.slotIds));
      outsideAvailability = !allowedSlots.has(item.slotId);
    }

    if (hasTeacherConflict) teacherConflictCount += 1;
    if (hasRoomConflict) roomConflictCount += 1;
    if (outsideAvailability) availabilityConflictCount += 1;

    return {
      assignmentId: item.assignmentId,
      requirementId: item.requirementId,
      facultyId: item.facultyId,
      facultyCode: faculty?.facultyCode ?? "FAC",
      facultyName: faculty?.displayName ?? item.facultyId.slice(0, 8),
      courseCode: item.courseCode,
      classGroup: item.classGroup,
      roomId: item.roomId,
      roomLabel: room ? `${room.code} (${room.capacity})` : item.roomId.slice(0, 8),
      slotId: item.slotId,
      slotLabel: slot ? `${slot.day} ${slot.startTime}–${slot.endTime}` : item.slotId.slice(0, 8),
      isLocked: item.isLocked,
      hasTeacherConflict,
      hasRoomConflict,
      outsideAvailability,
    };
  });

  const facultyLoads: FacultyLoadSummary[] = (inputPayload?.faculty ?? []).map((member) => ({
    facultyId: member.id,
    facultyCode: member.facultyCode,
    displayName: member.displayName,
    assignedSessions: sessionsPerFaculty.get(member.id) ?? 0,
    minWeeklyHours: member.minWeeklyHours,
    maxWeeklyHours: member.maxWeeklyHours,
  }));

  return {
    rows,
    facultyLoads,
    teacherConflictCount,
    roomConflictCount,
    availabilityConflictCount,
    unscheduledCount: unscheduledIds.length,
  };
}
