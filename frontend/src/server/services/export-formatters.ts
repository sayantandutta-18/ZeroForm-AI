/**
 * Deterministic workflow-specific export formatters (CSV, print HTML, ICS) for CP-39.
 * Pure functions: identical inputs always produce byte-for-byte identical output.
 */

import type {
  CoursePlannerInputPayload,
  CoursePlannerOutputPayload,
  ExamSeatingInputPayload,
  ExamSeatingOutputPayload,
  GeneratedSchedule,
  StudentArrangementInputPayload,
  StudentArrangementOutputPayload,
  TeacherScheduleInputPayload,
  TeacherScheduleOutputPayload,
  TimeSlot,
  ValidationReport,
  Workspace,
} from "@/types";
import { DAY_OF_WEEK_INDEX } from "../solver/index.ts";

export interface TabularExportModel {
  headers: readonly string[];
  rows: readonly (readonly string[])[];
}

/* -------------------------------------------------------------------------- */
/* Safe Encoding Helpers                                                      */
/* -------------------------------------------------------------------------- */

const FORMULA_TRIGGER_PREFIX = /^[=+\-@\t\r]/;

export function formatCsvCell(raw: string | number | boolean | null | undefined): string {
  const str = raw === null || raw === undefined ? "" : String(raw);
  const safe = FORMULA_TRIGGER_PREFIX.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function renderCsv(
  headers: readonly string[],
  rows: readonly (readonly string[])[]
): string {
  const headerLine = headers.map((h) => formatCsvCell(h)).join(",");
  const bodyLines = rows.map((row) => row.map((cell) => formatCsvCell(cell)).join(","));
  return [headerLine, ...bodyLines].join("\n");
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeIcsText(raw: string): string {
  return raw
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function toIcsUtcStamp(iso: string): string {
  const digits = iso.replace(/[^0-9]/g, "");
  if (digits.length >= 14) {
    return `${digits.slice(0, 8)}T${digits.slice(8, 14)}Z`;
  }
  return "20261220T000000Z";
}

function formatDayToSeedDate(day: TimeSlot["day"]): string {
  const offset = DAY_OF_WEEK_INDEX[day] ?? 0;
  // Deterministic Monday anchor week for repeating academic timetables
  const dayNum = 21 + offset;
  return `202612${String(dayNum).padStart(2, "0")}`;
}

function formatTimeDigits(hhmm: string): string {
  return `${hhmm.replace(":", "")}00`;
}

/* -------------------------------------------------------------------------- */
/* Workflow Tabular Models (Exact Columns + Deterministic Ordering)           */
/* -------------------------------------------------------------------------- */

function buildCoursePlannerTable(
  version: number,
  input: CoursePlannerInputPayload | null,
  output: CoursePlannerOutputPayload
): TabularExportModel {
  const courseById = new Map(input?.courses.map((c) => [c.id, c]) ?? []);
  const roomById = new Map(input?.rooms.map((r) => [r.id, r]) ?? []);
  const slotById = new Map(input?.timeSlots.map((s) => [s.id, s]) ?? []);

  const sorted = [...output.placements].sort(
    (a, b) =>
      a.courseCode.localeCompare(b.courseCode) ||
      a.section.localeCompare(b.section) ||
      a.assignmentId.localeCompare(b.assignmentId)
  );

  return {
    headers: [
      "version",
      "assignmentId",
      "courseCode",
      "courseTitle",
      "credits",
      "departmentCode",
      "section",
      "roomCode",
      "roomName",
      "day",
      "startTime",
      "endTime",
      "slotLabel",
      "enrolledCount",
      "isLocked",
    ],
    rows: sorted.map((p) => {
      const course = courseById.get(p.courseId);
      const room = roomById.get(p.roomId);
      const slot = slotById.get(p.slotId);
      return [
        String(version),
        p.assignmentId,
        p.courseCode,
        course?.title ?? p.courseCode,
        course ? String(course.credits) : "",
        course?.departmentCode ?? "",
        p.section,
        room?.code ?? p.roomId,
        room?.name ?? "",
        slot?.day ?? "",
        slot?.startTime ?? "",
        slot?.endTime ?? "",
        slot?.label ?? p.slotId,
        String(p.enrolledCount),
        String(p.isLocked),
      ];
    }),
  };
}

function buildExamSeatingTable(
  version: number,
  input: ExamSeatingInputPayload | null,
  output: ExamSeatingOutputPayload
): TabularExportModel {
  const candById = new Map(input?.candidates.map((c) => [c.id, c]) ?? []);
  const roomById = new Map(input?.rooms.map((r) => [r.id, r]) ?? []);
  const seatById = new Map(
    input?.rooms.flatMap((r) => r.seats.map((s) => [s.id, s] as const)) ?? []
  );

  const sorted = [...output.allocations].sort((a, b) => {
    const roomA = roomById.get(a.roomId)?.code ?? a.roomId;
    const roomB = roomById.get(b.roomId)?.code ?? b.roomId;
    const seatA = seatById.get(a.seatId);
    const seatB = seatById.get(b.seatId);
    return (
      roomA.localeCompare(roomB) ||
      (seatA?.row ?? 0) - (seatB?.row ?? 0) ||
      (seatA?.column ?? 0) - (seatB?.column ?? 0) ||
      a.candidateNumber.localeCompare(b.candidateNumber) ||
      a.assignmentId.localeCompare(b.assignmentId)
    );
  });

  return {
    headers: [
      "version",
      "assignmentId",
      "sessionCode",
      "examDate",
      "candidateNumber",
      "candidateName",
      "cohort",
      "courseCode",
      "roomCode",
      "seatLabel",
      "row",
      "column",
      "requiresAccessibleSeat",
      "isLocked",
    ],
    rows: sorted.map((a) => {
      const cand = candById.get(a.candidateId);
      const room = roomById.get(a.roomId);
      const seat = seatById.get(a.seatId);
      return [
        String(version),
        a.assignmentId,
        input?.session.code ?? "",
        input?.session.examDate ?? "",
        a.candidateNumber,
        cand?.displayName ?? "",
        cand?.cohort ?? "",
        cand?.courseCode ?? "",
        room?.code ?? a.roomId,
        a.seatLabel,
        seat ? String(seat.row) : "",
        seat ? String(seat.column) : "",
        String(Boolean(cand?.requiresAccessibleSeat)),
        String(a.isLocked),
      ];
    }),
  };
}

function buildStudentArrangementTable(
  version: number,
  input: StudentArrangementInputPayload | null,
  output: StudentArrangementOutputPayload
): TabularExportModel {
  const studentById = new Map(input?.students.map((s) => [s.id, s]) ?? []);
  const sortedTeams = [...output.teams].sort(
    (a, b) => a.teamLabel.localeCompare(b.teamLabel) || a.teamId.localeCompare(b.teamId)
  );

  const rows: string[][] = [];
  for (const team of sortedTeams) {
    const members = [...team.memberStudentIds].sort((idA, idB) => {
      const numA = studentById.get(idA)?.studentNumber ?? idA;
      const numB = studentById.get(idB)?.studentNumber ?? idB;
      return numA.localeCompare(numB);
    });
    for (const studentId of members) {
      const student = studentById.get(studentId);
      rows.push([
        String(version),
        team.teamId,
        team.teamLabel,
        student?.studentNumber ?? studentId,
        student?.displayName ?? "",
        student?.cohort ?? "",
        student?.departmentCode ?? "",
        student ? [...student.verifiedSkills].sort().join("; ") : "",
        [...team.coveredSkills].sort().join("; "),
        [...team.missingSkills].sort().join("; "),
        String(team.isLocked),
      ]);
    }
  }

  return {
    headers: [
      "version",
      "teamId",
      "teamLabel",
      "studentNumber",
      "displayName",
      "cohort",
      "departmentCode",
      "verifiedSkills",
      "coveredSkills",
      "missingSkills",
      "isLocked",
    ],
    rows,
  };
}

function buildTeacherScheduleTable(
  version: number,
  input: TeacherScheduleInputPayload | null,
  output: TeacherScheduleOutputPayload
): TabularExportModel {
  const facultyById = new Map(input?.faculty.map((f) => [f.id, f]) ?? []);
  const roomById = new Map(input?.rooms.map((r) => [r.id, r]) ?? []);
  const slotById = new Map(input?.timeSlots.map((s) => [s.id, s]) ?? []);

  const sorted = [...output.assignments].sort((a, b) => {
    const slotA = slotById.get(a.slotId);
    const slotB = slotById.get(b.slotId);
    const dayDiff =
      (slotA ? (DAY_OF_WEEK_INDEX[slotA.day] ?? 9) : 9) -
      (slotB ? (DAY_OF_WEEK_INDEX[slotB.day] ?? 9) : 9);
    if (dayDiff !== 0) return dayDiff;
    const timeDiff = (slotA?.startTime ?? "").localeCompare(slotB?.startTime ?? "");
    if (timeDiff !== 0) return timeDiff;
    const facA = facultyById.get(a.facultyId)?.facultyCode ?? a.facultyId;
    const facB = facultyById.get(b.facultyId)?.facultyCode ?? b.facultyId;
    return (
      facA.localeCompare(facB) ||
      a.courseCode.localeCompare(b.courseCode) ||
      a.assignmentId.localeCompare(b.assignmentId)
    );
  });

  return {
    headers: [
      "version",
      "assignmentId",
      "facultyCode",
      "facultyName",
      "courseCode",
      "classGroup",
      "roomCode",
      "day",
      "startTime",
      "endTime",
      "slotLabel",
      "isLocked",
    ],
    rows: sorted.map((a) => {
      const fac = facultyById.get(a.facultyId);
      const room = roomById.get(a.roomId);
      const slot = slotById.get(a.slotId);
      return [
        String(version),
        a.assignmentId,
        fac?.facultyCode ?? a.facultyId,
        fac?.displayName ?? "",
        a.courseCode,
        a.classGroup,
        room?.code ?? a.roomId,
        slot?.day ?? "",
        slot?.startTime ?? "",
        slot?.endTime ?? "",
        slot?.label ?? a.slotId,
        String(a.isLocked),
      ];
    }),
  };
}

export function buildTabularExportModel(
  version: number,
  inputPayload:
    | CoursePlannerInputPayload
    | ExamSeatingInputPayload
    | StudentArrangementInputPayload
    | TeacherScheduleInputPayload
    | null,
  schedule: GeneratedSchedule
): TabularExportModel {
  switch (schedule.output.workflowKind) {
    case "course-planner":
      return buildCoursePlannerTable(
        version,
        inputPayload?.workflowKind === "course-planner" ? inputPayload : null,
        schedule.output
      );
    case "exam-seating":
      return buildExamSeatingTable(
        version,
        inputPayload?.workflowKind === "exam-seating" ? inputPayload : null,
        schedule.output
      );
    case "student-arrangement":
      return buildStudentArrangementTable(
        version,
        inputPayload?.workflowKind === "student-arrangement" ? inputPayload : null,
        schedule.output
      );
    case "teacher-schedule":
      return buildTeacherScheduleTable(
        version,
        inputPayload?.workflowKind === "teacher-schedule" ? inputPayload : null,
        schedule.output
      );
  }
}

/* -------------------------------------------------------------------------- */
/* Print-Friendly HTML & ICS Calendar Renderers                               */
/* -------------------------------------------------------------------------- */

export function renderPrintHtml(params: {
  workspace: Workspace;
  versionNumber: number;
  schedule: GeneratedSchedule;
  validationReport: ValidationReport | null;
  table: TabularExportModel;
}): string {
  const { workspace, versionNumber, schedule, validationReport, table } = params;
  const headerCells = table.headers.map((h) => `<th scope="col">${escapeHtml(h)}</th>`).join("");
  const bodyRows = table.rows
    .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`)
    .join("\n        ");

  const warningsHtml =
    validationReport && validationReport.findings.length > 0
      ? `<section aria-label="Validation Findings"><h2>Validation Findings</h2><ul>${validationReport.findings
          .map(
            (f) =>
              `<li><strong>[${escapeHtml(f.severity.toUpperCase())}] ${escapeHtml(f.ruleCode)}</strong>: ${escapeHtml(f.message)}</li>`
          )
          .join("")}</ul></section>`
      : "";

  return [
    "<!DOCTYPE html>",
    '<html lang="en">',
    "<head>",
    '  <meta charset="utf-8">',
    "  <meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'\">",
    `  <title>${escapeHtml(workspace.title)} — v${versionNumber} Print Export</title>`,
    "  <style>",
    "    body { font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; color: #0f172a; margin: 24px; }",
    "    h1 { font-size: 20px; margin: 0 0 8px; }",
    "    .meta { font-size: 13px; color: #334155; margin-bottom: 16px; }",
    "    table { width: 100%; border-collapse: collapse; font-size: 12px; }",
    "    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }",
    "    th { background: #f1f5f9; font-weight: 600; }",
    "    @media print { body { margin: 12mm; } tr { break-inside: avoid; } }",
    "  </style>",
    "</head>",
    "<body>",
    `  <h1>${escapeHtml(workspace.title)}</h1>`,
    `  <p class="meta">Workflow: ${escapeHtml(workspace.workflowKind)} | Version: v${versionNumber} | Status: ${escapeHtml(workspace.status)} | Solver: ${escapeHtml(schedule.metadata.solverVersion)} | Generated: ${escapeHtml(schedule.metadata.generatedAt)}</p>`,
    "  <table>",
    `    <thead><tr>${headerCells}</tr></thead>`,
    "    <tbody>",
    `        ${bodyRows}`,
    "    </tbody>",
    "  </table>",
    warningsHtml ? `  ${warningsHtml}` : "",
    "</body>",
    "</html>",
  ]
    .filter(Boolean)
    .join("\n");
}

export function renderIcsCalendar(params: {
  workspace: Workspace;
  versionNumber: number;
  inputPayload:
    | CoursePlannerInputPayload
    | ExamSeatingInputPayload
    | StudentArrangementInputPayload
    | TeacherScheduleInputPayload
    | null;
  schedule: GeneratedSchedule;
}): string {
  const { workspace, versionNumber, inputPayload, schedule } = params;
  const dtStamp = toIcsUtcStamp(schedule.metadata.generatedAt);
  const events: string[] = [];

  if (
    schedule.output.workflowKind === "course-planner" &&
    inputPayload?.workflowKind === "course-planner"
  ) {
    const slotById = new Map(inputPayload.timeSlots.map((s) => [s.id, s]));
    const roomById = new Map(inputPayload.rooms.map((r) => [r.id, r]));
    const placements = [...schedule.output.placements].sort((a, b) =>
      a.assignmentId.localeCompare(b.assignmentId)
    );
    for (const p of placements) {
      const slot = slotById.get(p.slotId);
      const room = roomById.get(p.roomId);
      if (!slot) continue;
      const dateStr = formatDayToSeedDate(slot.day);
      events.push(
        [
          "BEGIN:VEVENT",
          `UID:${p.assignmentId}@zeroform.local`,
          `DTSTAMP:${dtStamp}`,
          `DTSTART:${dateStr}T${formatTimeDigits(slot.startTime)}`,
          `DTEND:${dateStr}T${formatTimeDigits(slot.endTime)}`,
          `SUMMARY:${escapeIcsText(`${p.courseCode} (${p.section})`)}`,
          `LOCATION:${escapeIcsText(room?.code ?? p.roomId)}`,
          `DESCRIPTION:${escapeIcsText(`Version v${versionNumber} | Enrolled: ${p.enrolledCount}`)}`,
          "END:VEVENT",
        ].join("\r\n")
      );
    }
  } else if (
    schedule.output.workflowKind === "exam-seating" &&
    inputPayload?.workflowKind === "exam-seating"
  ) {
    const dateStr = inputPayload.session.examDate.replace(/-/g, "");
    const roomById = new Map(inputPayload.rooms.map((r) => [r.id, r]));
    const allocations = [...schedule.output.allocations].sort((a, b) =>
      a.assignmentId.localeCompare(b.assignmentId)
    );
    for (const a of allocations) {
      const room = roomById.get(a.roomId);
      events.push(
        [
          "BEGIN:VEVENT",
          `UID:${a.assignmentId}@zeroform.local`,
          `DTSTAMP:${dtStamp}`,
          `DTSTART:${dateStr}T${formatTimeDigits(inputPayload.session.startTime)}`,
          `DTEND:${dateStr}T${formatTimeDigits(inputPayload.session.endTime)}`,
          `SUMMARY:${escapeIcsText(`${inputPayload.session.code} — ${a.candidateNumber}`)}`,
          `LOCATION:${escapeIcsText(`${room?.code ?? a.roomId} Seat ${a.seatLabel}`)}`,
          `DESCRIPTION:${escapeIcsText(`Version v${versionNumber} | Session ${inputPayload.session.title}`)}`,
          "END:VEVENT",
        ].join("\r\n")
      );
    }
  } else if (
    schedule.output.workflowKind === "teacher-schedule" &&
    inputPayload?.workflowKind === "teacher-schedule"
  ) {
    const slotById = new Map(inputPayload.timeSlots.map((s) => [s.id, s]));
    const roomById = new Map(inputPayload.rooms.map((r) => [r.id, r]));
    const facultyById = new Map(inputPayload.faculty.map((f) => [f.id, f]));
    const assignments = [...schedule.output.assignments].sort((a, b) =>
      a.assignmentId.localeCompare(b.assignmentId)
    );
    for (const a of assignments) {
      const slot = slotById.get(a.slotId);
      const room = roomById.get(a.roomId);
      const fac = facultyById.get(a.facultyId);
      if (!slot) continue;
      const dateStr = formatDayToSeedDate(slot.day);
      events.push(
        [
          "BEGIN:VEVENT",
          `UID:${a.assignmentId}@zeroform.local`,
          `DTSTAMP:${dtStamp}`,
          `DTSTART:${dateStr}T${formatTimeDigits(slot.startTime)}`,
          `DTEND:${dateStr}T${formatTimeDigits(slot.endTime)}`,
          `SUMMARY:${escapeIcsText(`${a.courseCode} (${a.classGroup}) — ${fac?.facultyCode ?? a.facultyId}`)}`,
          `LOCATION:${escapeIcsText(room?.code ?? a.roomId)}`,
          `DESCRIPTION:${escapeIcsText(`Version v${versionNumber}`)}`,
          "END:VEVENT",
        ].join("\r\n")
      );
    }
  } else {
    events.push(
      [
        "BEGIN:VEVENT",
        `UID:${schedule.id}@zeroform.local`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART:${dtStamp}`,
        `SUMMARY:${escapeIcsText(`${workspace.title} (v${versionNumber})`)}`,
        `DESCRIPTION:${escapeIcsText(`Workflow: ${workspace.workflowKind} | Assignments: ${schedule.assignments.length}`)}`,
        "END:VEVENT",
      ].join("\r\n")
    );
  }

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//ZeroForm AI//Schedule Export v${versionNumber}//EN`,
    "CALSCALE:GREGORIAN",
    `X-ZEROFORM-VERSION:${versionNumber}`,
    `X-WR-CALNAME:${escapeIcsText(`${workspace.title} (v${versionNumber})`)}`,
    ...events,
    "END:VCALENDAR",
  ].join("\r\n");
}
