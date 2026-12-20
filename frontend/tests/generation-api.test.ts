import assert from "node:assert/strict";
import test from "node:test";
import { LocalDemoPersistenceAdapter, type AccessPrincipal } from "../src/server/adapters/index.ts";
import {
  createWorkspaceGenerationHandlers,
  createWorkspaceItemHandlers,
  createWorkspacesCollectionHandlers,
} from "../src/server/http/index.ts";
import {
  DEMO_INSTITUTION_ID,
  createWorkspaceRepository,
} from "../src/server/repositories/index.ts";
import { getWorkflowSeedPreset } from "../src/server/seeds/index.ts";
import { createServerServices, type SolverPort } from "../src/server/services/index.ts";
import type { CoursePlannerInputPayload, WorkflowKind } from "../src/types/index.ts";

const DEMO_PRINCIPAL: AccessPrincipal = {
  isAuthenticated: false,
  isDemoMode: true,
};

async function createTestWorkspace(
  adapter: LocalDemoPersistenceAdapter,
  workflowKind: WorkflowKind,
  loadDemoSeed = false,
  seedVariant: "standard" | "conflict" = "standard"
) {
  const workspaces = createWorkspacesCollectionHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const res = await workspaces.POST(
    new Request("http://localhost/api/v1/workspaces", {
      method: "POST",
      body: JSON.stringify({
        workflowKind,
        title: `Generation API ${workflowKind} (${seedVariant})`,
        loadDemoSeed: loadDemoSeed && seedVariant === "standard",
      }),
    })
  );
  assert.equal(res.status, 201);
  const created = (await res.json()).data.workspace as {
    id: string;
    currentVersion: number;
    workflowKind: WorkflowKind;
  };
  if (!loadDemoSeed || seedVariant === "standard") {
    return created;
  }

  const conflictSeed = getWorkflowSeedPreset(workflowKind, "conflict");
  const itemHandlers = createWorkspaceItemHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const patchRes = await itemHandlers.PATCH(
    new Request(`http://localhost/api/v1/workspaces/${created.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        expectedVersion: created.currentVersion,
        inputPayload: conflictSeed.inputPayload,
        constraints: conflictSeed.constraints,
      }),
    }),
    { params: Promise.resolve({ workspaceId: created.id }) }
  );
  assert.equal(patchRes.status, 200);
  return (await patchRes.json()).data.workspace as {
    id: string;
    currentVersion: number;
    workflowKind: WorkflowKind;
  };
}

async function callGenerate(
  adapter: LocalDemoPersistenceAdapter,
  workspaceId: string,
  payload: Record<string, unknown>,
  principal: AccessPrincipal = DEMO_PRINCIPAL,
  customSolverPort?: SolverPort
) {
  const handlers = createWorkspaceGenerationHandlers({
    adapter,
    resolvePrincipal: () => principal,
    ...(customSolverPort
      ? { getServices: () => createServerServices({ adapter, solverPort: customSolverPort }) }
      : {}),
  });
  const res = await handlers.POST(
    new Request(`http://localhost/api/v1/workspaces/${workspaceId}/generate`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
    { params: Promise.resolve({ workspaceId }) }
  );
  return { status: res.status, body: await res.json() };
}

test("CP-38 generates valid schedules across all four small workflow datasets and records pre-generation snapshot", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const repo = createWorkspaceRepository(adapter);

  for (const kind of [
    "course-planner",
    "exam-seating",
    "student-arrangement",
    "teacher-schedule",
  ] as const) {
    const ws = await createTestWorkspace(adapter, kind, true, "standard");
    const { status, body } = await callGenerate(adapter, ws.id, {
      expectedVersion: ws.currentVersion,
      preserveLockedAssignments: true,
    });

    assert.equal(status, 200, `Expected HTTP 200 for ${kind}`);
    assert.equal(body.data.status, "GENERATED", `Expected GENERATED for ${kind}`);
    assert.equal(body.data.generationStatus, "completed", `Expected completed for ${kind}`);
    assert.equal(body.data.progress.percent, 100);
    assert.equal(body.data.progress.timedOut, false);
    assert.equal(body.data.validationReport.isValid, true, `Expected valid report for ${kind}`);
    assert.equal(body.data.workspaceVersion, ws.currentVersion + 2);

    const versions = await repo.listVersions(DEMO_PRINCIPAL, ws.id);
    assert.equal(
      versions.some((v) => v.changeSummary === "Pre-generation checkpoint snapshot"),
      true
    );
  }
});

test("CP-38 solves medium 24-course CBCS schedule cleanly within runtime and iteration bounds", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const seed = getWorkflowSeedPreset("course-planner", "standard");
  const ws = await createTestWorkspace(adapter, "course-planner", false);

  const rooms = Array.from({ length: 6 }, (_, i) => ({
    id: `66666666-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    code: `MED-RM-${i + 1}`,
    name: `Medium Room ${i + 1}`,
    capacity: 80,
    capabilities: ["projector", "audio"],
  }));

  const days = ["MON", "TUE", "WED", "THU", "FRI"] as const;
  const slots = days.flatMap((day, dIdx) => [
    {
      id: `77777777-0000-4000-8000-${String(dIdx * 2 + 1).padStart(12, "0")}`,
      code: `${day}-09`,
      day,
      startTime: "09:00",
      endTime: "10:00",
      label: `${day} 09:00–10:00`,
    },
    {
      id: `77777777-0000-4000-8000-${String(dIdx * 2 + 2).padStart(12, "0")}`,
      code: `${day}-11`,
      day,
      startTime: "11:00",
      endTime: "12:00",
      label: `${day} 11:00–12:00`,
    },
  ]);

  const courses = Array.from({ length: 24 }, (_, i) => ({
    id: `88888888-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    code: `MED${101 + i}`,
    title: `Medium Scale Course ${i + 1}`,
    credits: 2,
    departmentCode: i % 2 === 0 ? "CSE" : "ECE",
    category: "CORE" as const,
    expectedEnrollment: 50,
    requiredCapabilities: ["projector"],
  }));

  const mediumPayload: CoursePlannerInputPayload = {
    workflowKind: "course-planner",
    academicTerm: "Medium Scale Demo Term",
    creditPolicy: { minCredits: 12, maxCredits: 60, allowDecimalCredits: false },
    courses,
    rooms,
    timeSlots: slots,
  };

  const itemHandlers = createWorkspaceItemHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const patchRes = await itemHandlers.PATCH(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        expectedVersion: ws.currentVersion,
        inputPayload: mediumPayload,
        constraints: seed.constraints.map((c) => ({ ...c, workspaceId: ws.id })),
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(patchRes.status, 200);
  const patchedVersion = (await patchRes.json()).data.workspace.currentVersion as number;

  const { status, body } = await callGenerate(adapter, ws.id, {
    expectedVersion: patchedVersion,
    maxIterations: 5000,
    timeoutMs: 5000,
  });
  assert.equal(status, 200);
  assert.equal(body.data.status, "GENERATED");
  assert.equal(body.data.generationStatus, "completed");
  assert.equal(body.data.schedule.output.placements.length, 24);
  assert.equal(body.data.validationReport.isValid, true);
});

test("CP-38 returns explicit infeasibility status and diagnostics for impossible conflict datasets", async () => {
  const adapter = new LocalDemoPersistenceAdapter();

  for (const kind of [
    "course-planner",
    "exam-seating",
    "student-arrangement",
    "teacher-schedule",
  ] as const) {
    const ws = await createTestWorkspace(adapter, kind, true, "conflict");
    const { status, body } = await callGenerate(adapter, ws.id, {
      expectedVersion: ws.currentVersion,
    });

    assert.equal(status, 200);
    assert.equal(body.data.status, "SOLVER_FAILED", `Expected SOLVER_FAILED for ${kind}`);
    assert.equal(body.data.generationStatus, "infeasible", `Expected infeasible for ${kind}`);
    assert.equal(body.data.validationReport.isValid, false);
    assert.equal(body.data.schedule.explanations.length > 0, true);
    assert.equal(body.data.warnings.length > 0, true);
  }
});

test("CP-38 halts gracefully on iteration exhaustion and wall-clock timeout without corrupting workspace state", async () => {
  const adapter = new LocalDemoPersistenceAdapter();

  // 1. Tight iteration cap -> deterministic timed_out
  const wsIter = await createTestWorkspace(adapter, "course-planner", true, "standard");
  const iterRes = await callGenerate(adapter, wsIter.id, {
    expectedVersion: wsIter.currentVersion,
    maxIterations: 1,
    timeoutMs: 5000,
  });
  assert.equal(iterRes.status, 200);
  assert.equal(iterRes.body.data.status, "SOLVER_FAILED");
  assert.equal(iterRes.body.data.generationStatus, "timed_out");
  assert.equal(iterRes.body.data.progress.timedOut, true);
  assert.equal(iterRes.body.data.progress.iterations, 1);

  // 2. Async solver exceeding wall-clock timeoutMs -> runtime race halts cleanly
  const wsClock = await createTestWorkspace(adapter, "exam-seating", true, "standard");
  const slowSolverPort: SolverPort = {
    async solve(input) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      return {
        id: "99999999-0000-4000-8000-000000000001",
        workspaceId: input.workspace.id,
        versionNumber: input.versionNumber,
        workflowKind: input.workspace.workflowKind,
        status: "completed",
        output: { workflowKind: "exam-seating", allocations: [], unseatedCandidateIds: [] },
        assignments: [],
        hardConstraintsPassed: true,
        softScore: 100,
        explanations: ["Should have timed out first"],
        metadata: {
          solverVersion: "slow-test",
          algorithm: "slow-test",
          durationMs: 250,
          iterations: 1,
          timedOut: false,
          constraintSetHash: "slow",
          aiAssisted: false,
          generatedBy: input.actorId,
          generatedAt: new Date().toISOString(),
        },
      };
    },
  };

  const clockRes = await callGenerate(
    adapter,
    wsClock.id,
    {
      expectedVersion: wsClock.currentVersion,
      maxIterations: 1000,
      timeoutMs: 50,
    },
    DEMO_PRINCIPAL,
    slowSolverPort
  );
  assert.equal(clockRes.status, 200);
  assert.equal(clockRes.body.data.status, "SOLVER_FAILED");
  assert.equal(clockRes.body.data.generationStatus, "timed_out");
  assert.equal(clockRes.body.data.progress.timedOut, true);
});

test("CP-38 preserves locked assignments across regeneration and enforces input/version/auth guards", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const repo = createWorkspaceRepository(adapter);

  // Preserve locked CBCS placement
  const ws = await createTestWorkspace(adapter, "course-planner", true, "standard");
  const firstRun = await callGenerate(adapter, ws.id, { expectedVersion: ws.currentVersion });
  assert.equal(firstRun.status, 200);
  const firstPlacements = [...firstRun.body.data.schedule.output.placements];
  const lockedCourse = firstPlacements[0]!;
  firstPlacements[0] = { ...lockedCourse, isLocked: true };
  await repo.update(DEMO_PRINCIPAL, ws.id, firstRun.body.data.workspaceVersion, {
    schedule: {
      ...firstRun.body.data.schedule,
      output: {
        ...firstRun.body.data.schedule.output,
        placements: firstPlacements,
      },
    },
  });

  const secondRun = await callGenerate(adapter, ws.id, {
    expectedVersion: firstRun.body.data.workspaceVersion + 1,
    preserveLockedAssignments: true,
  });
  assert.equal(secondRun.status, 200);
  const preserved = secondRun.body.data.schedule.output.placements.find(
    (p: { courseId: string }) => p.courseId === lockedCourse.courseId
  );
  assert.equal(preserved.roomId, lockedCourse.roomId);
  assert.equal(preserved.slotId, lockedCourse.slotId);
  assert.equal(preserved.isLocked, true);

  // 422 missing dataset
  const emptyWs = await createTestWorkspace(adapter, "course-planner", false);
  const missingRes = await callGenerate(adapter, emptyWs.id, {
    expectedVersion: emptyWs.currentVersion,
  });
  assert.equal(missingRes.status, 422);
  assert.equal(missingRes.body.error.code, "VALIDATION_FAILED");

  // 409 stale expectedVersion
  const conflictRes = await callGenerate(adapter, ws.id, { expectedVersion: 999 });
  assert.equal(conflictRes.status, 409);
  assert.equal(conflictRes.body.error.code, "VERSION_CONFLICT");

  // 401 unauthenticated & 403 unauthorized role
  const unauthRes = await callGenerate(
    adapter,
    ws.id,
    { expectedVersion: 1 },
    {
      isAuthenticated: false,
      isDemoMode: false,
    }
  );
  assert.equal(unauthRes.status, 401);

  const forbiddenRes = await callGenerate(
    adapter,
    ws.id,
    { expectedVersion: 1 },
    {
      isAuthenticated: true,
      isDemoMode: false,
      userId: "88888888-8888-4888-8888-888888888888",
      institutionId: DEMO_INSTITUTION_ID,
      role: "viewer",
    }
  );
  assert.equal(forbiddenRes.status, 403);
});
