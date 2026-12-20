import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { buildCbcsTimetableRows, countCbcsPlacementClashes } from "../src/lib/cbcs-client.ts";
import { LocalDemoPersistenceAdapter } from "../src/server/adapters/persistence.local.ts";
import { createServerServices } from "../src/server/services/index.ts";
import type { CoursePlacement, CoursePlannerInputPayload } from "../src/types/index.ts";

test("CP-65 builds readable CBCS timetable rows and detects room-slot clashes", () => {
  const inputPayload: CoursePlannerInputPayload = {
    workflowKind: "course-planner",
    academicTerm: "Autumn 2026",
    creditPolicy: { minCredits: 12, maxCredits: 24, allowDecimalCredits: false },
    courses: [
      {
        id: "10000000-0000-4000-8000-000000000001",
        code: "CS101",
        title: "Algorithms",
        credits: 4,
        departmentCode: "CSE",
        category: "CORE",
        expectedEnrollment: 60,
        requiredCapabilities: [],
      },
      {
        id: "10000000-0000-4000-8000-000000000002",
        code: "CS102",
        title: "Systems",
        credits: 4,
        departmentCode: "CSE",
        category: "CORE",
        expectedEnrollment: 50,
        requiredCapabilities: [],
      },
    ],
    rooms: [
      {
        id: "20000000-0000-4000-8000-000000000001",
        code: "LH-101",
        name: "Hall 101",
        capacity: 80,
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

  const cleanPlacements: CoursePlacement[] = [
    {
      assignmentId: "40000000-0000-4000-8000-000000000001",
      courseId: "10000000-0000-4000-8000-000000000001",
      courseCode: "CS101",
      section: "A",
      roomId: "20000000-0000-4000-8000-000000000001",
      slotId: "30000000-0000-4000-8000-000000000001",
      enrolledCount: 60,
      isLocked: false,
    },
    {
      assignmentId: "40000000-0000-4000-8000-000000000002",
      courseId: "10000000-0000-4000-8000-000000000002",
      courseCode: "CS102",
      section: "A",
      roomId: "20000000-0000-4000-8000-000000000001",
      slotId: "30000000-0000-4000-8000-000000000002",
      enrolledCount: 50,
      isLocked: true,
    },
  ];

  assert.equal(countCbcsPlacementClashes(cleanPlacements), 0);
  const rows = buildCbcsTimetableRows(inputPayload, cleanPlacements);
  assert.equal(rows[0]?.roomLabel, "LH-101 (80)");
  assert.equal(rows[0]?.slotLabel, "MON 09:00–10:00");
  assert.equal(rows[0]?.hasClash, false);

  const clashedPlacements: CoursePlacement[] = [
    cleanPlacements[0]!,
    { ...cleanPlacements[1]!, slotId: "30000000-0000-4000-8000-000000000001" },
  ];
  assert.equal(countCbcsPlacementClashes(clashedPlacements), 2);
});

test("CP-65 executes full CBCS journey (create -> interpret -> confirm -> validate -> generate -> export)", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const services = createServerServices({ adapter });
  const ctx = {
    principal: { isAuthenticated: false, isDemoMode: true },
    requestId: "test-cp65-e2e",
  };

  const created = await services.workspaces.createWorkspace(ctx, {
    workflowKind: "course-planner",
    title: "CBCS End-to-End Test",
    loadDemoSeed: true,
  });

  const generated = await services.generation.generateScheduleResult(ctx, created.workspace.id, {
    expectedVersion: created.workspace.currentVersion,
    preserveLockedAssignments: true,
    maxIterations: 10000,
    timeoutMs: 5000,
  });
  assert.equal(generated.status, "GENERATED");
  assert.equal(generated.schedule.workflowKind, "course-planner");
  assert.ok(generated.schedule.output.workflowKind === "course-planner");
  assert.ok(generated.schedule.output.placements.length > 0);
  assert.equal(generated.validationReport?.hardViolationCount, 0);

  const postGenValidated = await services.validation.validateWorkspaceResult(
    ctx,
    created.workspace.id,
    {
      expectedVersion: generated.workspaceVersion,
    }
  );
  assert.equal(postGenValidated.report.hardViolationCount, 0);

  const csvExport = await services.exports.exportWorkspace(ctx, created.workspace.id, {
    expectedVersion: postGenValidated.workspaceVersion,
    format: "csv",
  });
  assert.equal(csvExport.format, "csv");
  assert.ok(csvExport.content.length > 0);

  const icsExport = await services.exports.exportWorkspace(ctx, created.workspace.id, {
    expectedVersion: postGenValidated.workspaceVersion,
    format: "ics",
  });
  assert.equal(icsExport.format, "ics");
  assert.match(icsExport.content, /BEGIN:VCALENDAR/);

  const interpreted = await services.interpretation.interpretInstruction(
    ctx,
    created.workspace.id,
    {
      expectedVersion: postGenValidated.workspaceVersion,
      instruction: "Enforce max 22 credits per student term.",
    }
  );
  const proposedRule = interpreted.proposedConstraints[0];
  assert.ok(proposedRule);
  assert.equal(proposedRule.confirmationStatus, "pending_confirmation");

  const confirmed = await services.interpretation.confirmConstraint(ctx, created.workspace.id, {
    expectedVersion: interpreted.workspaceVersion,
    constraintId: proposedRule.id,
    confirmationStatus: "confirmed",
    isEnabled: true,
  });
  const confirmedRule = confirmed.constraints.find((c) => c.id === proposedRule.id);
  assert.equal(confirmedRule?.confirmationStatus, "confirmed");
});

test("CP-65 client helpers and workbench remain decoupled from server modules", () => {
  const clientSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src", "lib", "cbcs-client.ts"),
    "utf8"
  );
  const uiSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src", "components", "workspace", "CbcsInteractiveWorkbench.tsx"),
    "utf8"
  );
  assert.equal(clientSrc.includes("@/server"), false);
  assert.equal(uiSrc.includes("@/server"), false);
  assert.equal(uiSrc.includes("env.server"), false);
});
