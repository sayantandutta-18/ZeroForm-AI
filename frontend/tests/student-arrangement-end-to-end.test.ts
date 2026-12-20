import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  buildStudentArrangementView,
  moveStudentBetweenPods,
  toggleTeamPodLocked,
} from "../src/lib/student-arrangement-client.ts";
import { LocalDemoPersistenceAdapter } from "../src/server/adapters/persistence.local.ts";
import { createServerServices } from "../src/server/services/index.ts";
import type { StudentArrangementInputPayload, StudentTeamPod } from "../src/types/index.ts";

test("CP-67 moves students between pods without duplicates or missing members and tracks size bounds", () => {
  const payload: StudentArrangementInputPayload = {
    workflowKind: "student-arrangement",
    cohortLabel: "BTech-2026",
    policy: {
      minSize: 2,
      maxSize: 3,
      allowRemainderTeam: false,
      requiredSkillsPerTeam: ["typescript"],
      enableSensitiveBalanceRules: false,
    },
    students: [
      {
        id: "10000000-0000-4000-8000-000000000001",
        studentNumber: "S1",
        displayName: "Student 1",
        cohort: "BTech-2026",
        departmentCode: "CSE",
        verifiedSkills: ["typescript"],
      },
      {
        id: "10000000-0000-4000-8000-000000000002",
        studentNumber: "S2",
        displayName: "Student 2",
        cohort: "BTech-2026",
        departmentCode: "CSE",
        verifiedSkills: ["python"],
      },
      {
        id: "10000000-0000-4000-8000-000000000003",
        studentNumber: "S3",
        displayName: "Student 3",
        cohort: "BTech-2026",
        departmentCode: "ECE",
        verifiedSkills: ["typescript"],
      },
      {
        id: "10000000-0000-4000-8000-000000000004",
        studentNumber: "S4",
        displayName: "Student 4",
        cohort: "BTech-2026",
        departmentCode: "ME",
        verifiedSkills: ["cad"],
      },
    ],
  };

  const initialTeams: StudentTeamPod[] = [
    {
      teamId: "20000000-0000-4000-8000-000000000001",
      teamLabel: "Pod A",
      memberStudentIds: [
        "10000000-0000-4000-8000-000000000001",
        "10000000-0000-4000-8000-000000000002",
      ],
      coveredSkills: ["typescript"],
      missingSkills: [],
      isLocked: false,
    },
    {
      teamId: "20000000-0000-4000-8000-000000000002",
      teamLabel: "Pod B",
      memberStudentIds: [
        "10000000-0000-4000-8000-000000000003",
        "10000000-0000-4000-8000-000000000004",
      ],
      coveredSkills: ["typescript"],
      missingSkills: [],
      isLocked: false,
    },
  ];

  const locked = toggleTeamPodLocked(initialTeams, "20000000-0000-4000-8000-000000000001");
  assert.equal(locked[0]?.isLocked, true);

  const moved = moveStudentBetweenPods(
    locked,
    "10000000-0000-4000-8000-000000000002",
    "20000000-0000-4000-8000-000000000001",
    "20000000-0000-4000-8000-000000000002"
  );

  const view = buildStudentArrangementView(payload, moved, []);
  assert.equal(view.duplicateStudentIds.length, 0);
  assert.equal(view.unassignedCount, 0);
  assert.equal(view.assignedCount, 4);
  // Pod A now has 1 member (< minSize 2) -> size bound warning flagged
  assert.equal(view.pods[0]?.isSizeOutOfBounds, true);
  assert.equal(view.pods[1]?.members.length, 3);
  assert.equal(view.pods[1]?.isSizeOutOfBounds, false);
});

test("CP-67 executes end-to-end student arrangement generation, validation, and export", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const services = createServerServices({ adapter });
  const ctx = {
    principal: { isAuthenticated: false, isDemoMode: true },
    requestId: "test-cp67-e2e",
  };

  const created = await services.workspaces.createWorkspace(ctx, {
    workflowKind: "student-arrangement",
    title: "Student Arrangement E2E",
    loadDemoSeed: true,
  });

  const generated = await services.generation.generateScheduleResult(ctx, created.workspace.id, {
    expectedVersion: created.workspace.currentVersion,
    preserveLockedAssignments: true,
    maxIterations: 10000,
    timeoutMs: 5000,
  });
  assert.equal(generated.status, "GENERATED");
  assert.equal(generated.schedule.workflowKind, "student-arrangement");
  assert.ok(generated.schedule.output.workflowKind === "student-arrangement");
  assert.ok(generated.schedule.output.teams.length > 0);
  assert.equal(generated.validationReport?.hardViolationCount, 0);

  const validated = await services.validation.validateWorkspaceResult(ctx, created.workspace.id, {
    expectedVersion: generated.workspaceVersion,
  });
  assert.equal(validated.report.hardViolationCount, 0);

  const csvExport = await services.exports.exportWorkspace(ctx, created.workspace.id, {
    expectedVersion: validated.workspaceVersion,
    format: "csv",
  });
  assert.equal(csvExport.format, "csv");
  assert.ok(csvExport.content.length > 0);
});

test("CP-67 student arrangement helpers and workbench remain decoupled from server modules", () => {
  const clientSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src", "lib", "student-arrangement-client.ts"),
    "utf8"
  );
  const uiSrc = fs.readFileSync(
    path.resolve(
      process.cwd(),
      "src",
      "components",
      "workspace",
      "StudentArrangementInteractiveWorkbench.tsx"
    ),
    "utf8"
  );
  assert.equal(clientSrc.includes("@/server"), false);
  assert.equal(uiSrc.includes("@/server"), false);
  assert.equal(uiSrc.includes("env.server"), false);
});
