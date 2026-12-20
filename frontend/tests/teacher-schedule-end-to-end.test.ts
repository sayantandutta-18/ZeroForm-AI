import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { buildTeacherScheduleView } from "../src/lib/teacher-schedule-client.ts";
import { LocalDemoPersistenceAdapter } from "../src/server/adapters/persistence.local.ts";
import { createServerServices } from "../src/server/services/index.ts";
import type { TeacherScheduleInputPayload, TeachingAssignment } from "../src/types/index.ts";

test("CP-68 detects teacher overlaps, room overlaps, and availability mismatches cleanly", () => {
  const payload: TeacherScheduleInputPayload = {
    workflowKind: "teacher-schedule",
    academicTerm: "Autumn 2026",
    faculty: [
      {
        id: "10000000-0000-4000-8000-000000000001",
        facultyCode: "FAC-1",
        displayName: "Instructor One",
        departmentCode: "CSE",
        minWeeklyHours: 2,
        maxWeeklyHours: 12,
        maxConsecutiveHours: 3,
        availableWindows: [{ day: "MON", slotIds: ["30000000-0000-4000-8000-000000000001"] }],
      },
      {
        id: "10000000-0000-4000-8000-000000000002",
        facultyCode: "FAC-2",
        displayName: "Instructor Two",
        departmentCode: "CSE",
        minWeeklyHours: 2,
        maxWeeklyHours: 12,
        maxConsecutiveHours: 3,
        availableWindows: [],
      },
    ],
    requirements: [],
    rooms: [
      {
        id: "20000000-0000-4000-8000-000000000001",
        code: "R-101",
        name: "Room 101",
        capacity: 60,
        capabilities: [],
      },
      {
        id: "20000000-0000-4000-8000-000000000002",
        code: "R-102",
        name: "Room 102",
        capacity: 60,
        capabilities: [],
      },
    ],
    timeSlots: [
      {
        id: "30000000-0000-4000-8000-000000000001",
        code: "MON-09",
        day: "MON",
        startTime: "09:00",
        endTime: "10:00",
        label: "Mon 09:00–10:00",
      },
      {
        id: "30000000-0000-4000-8000-000000000002",
        code: "TUE-09",
        day: "TUE",
        startTime: "09:00",
        endTime: "10:00",
        label: "Tue 09:00–10:00",
      },
    ],
  };

  // Both teacher and room overlap on MON-09 + FAC-1 assigned outside availability on TUE-09 if moved
  const conflictedAssignments: TeachingAssignment[] = [
    {
      assignmentId: "40000000-0000-4000-8000-000000000001",
      requirementId: "50000000-0000-4000-8000-000000000001",
      facultyId: "10000000-0000-4000-8000-000000000001",
      courseCode: "CS101",
      classGroup: "CSE-A",
      roomId: "20000000-0000-4000-8000-000000000001",
      slotId: "30000000-0000-4000-8000-000000000001",
      isLocked: false,
    },
    {
      assignmentId: "40000000-0000-4000-8000-000000000002",
      requirementId: "50000000-0000-4000-8000-000000000002",
      facultyId: "10000000-0000-4000-8000-000000000001",
      courseCode: "CS102",
      classGroup: "CSE-B",
      roomId: "20000000-0000-4000-8000-000000000001",
      slotId: "30000000-0000-4000-8000-000000000001",
      isLocked: false,
    },
  ];

  const conflictView = buildTeacherScheduleView(payload, conflictedAssignments, []);
  assert.equal(conflictView.teacherConflictCount, 2);
  assert.equal(conflictView.roomConflictCount, 2);

  // Resolve conflict by moving second session to FAC-2, R-102, TUE-09
  const cleanAssignments: TeachingAssignment[] = [
    conflictedAssignments[0]!,
    {
      ...conflictedAssignments[1]!,
      facultyId: "10000000-0000-4000-8000-000000000002",
      roomId: "20000000-0000-4000-8000-000000000002",
      slotId: "30000000-0000-4000-8000-000000000002",
    },
  ];
  const cleanView = buildTeacherScheduleView(payload, cleanAssignments, []);
  assert.equal(cleanView.teacherConflictCount, 0);
  assert.equal(cleanView.roomConflictCount, 0);
  assert.equal(cleanView.availabilityConflictCount, 0);
});

test("CP-68 executes end-to-end teacher schedule generation, validation, and export", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const services = createServerServices({ adapter });
  const ctx = {
    principal: { isAuthenticated: false, isDemoMode: true },
    requestId: "test-cp68-e2e",
  };

  const created = await services.workspaces.createWorkspace(ctx, {
    workflowKind: "teacher-schedule",
    title: "Teacher Schedule E2E",
    loadDemoSeed: true,
  });

  const generated = await services.generation.generateScheduleResult(ctx, created.workspace.id, {
    expectedVersion: created.workspace.currentVersion,
    preserveLockedAssignments: true,
    maxIterations: 10000,
    timeoutMs: 5000,
  });
  assert.equal(generated.status, "GENERATED");
  assert.equal(generated.schedule.workflowKind, "teacher-schedule");
  assert.ok(generated.schedule.output.workflowKind === "teacher-schedule");
  assert.ok(generated.schedule.output.assignments.length > 0);
  assert.equal(generated.validationReport?.hardViolationCount, 0);

  const validated = await services.validation.validateWorkspaceResult(ctx, created.workspace.id, {
    expectedVersion: generated.workspaceVersion,
  });
  assert.equal(validated.report.hardViolationCount, 0);

  const icsExport = await services.exports.exportWorkspace(ctx, created.workspace.id, {
    expectedVersion: validated.workspaceVersion,
    format: "ics",
  });
  assert.equal(icsExport.format, "ics");
  assert.match(icsExport.content, /BEGIN:VCALENDAR/);
});

test("CP-68 teacher schedule helpers and workbench remain decoupled from server modules", () => {
  const clientSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src", "lib", "teacher-schedule-client.ts"),
    "utf8"
  );
  const uiSrc = fs.readFileSync(
    path.resolve(
      process.cwd(),
      "src",
      "components",
      "workspace",
      "TeacherScheduleInteractiveWorkbench.tsx"
    ),
    "utf8"
  );
  assert.equal(clientSrc.includes("@/server"), false);
  assert.equal(uiSrc.includes("@/server"), false);
  assert.equal(uiSrc.includes("env.server"), false);
});
