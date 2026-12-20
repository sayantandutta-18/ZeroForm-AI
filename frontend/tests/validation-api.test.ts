import assert from "node:assert/strict";
import test from "node:test";
import { LocalDemoPersistenceAdapter, type AccessPrincipal } from "../src/server/adapters/index.ts";
import {
  createWorkspaceItemHandlers,
  createWorkspaceValidationHandlers,
  createWorkspacesCollectionHandlers,
} from "../src/server/http/index.ts";
import {
  DEMO_INSTITUTION_ID,
  createWorkspaceRepository,
} from "../src/server/repositories/index.ts";
import { getWorkflowSeedPreset } from "../src/server/seeds/index.ts";

const DEMO_USER_ID = "00000000-0000-4000-8000-000000000001";
import {
  SOLVER_VERSION,
  generateCbcsSchedule,
  generateExamSeating,
} from "../src/server/solver/index.ts";
import type {
  ConstraintRule,
  GeneratedSchedule,
  StudentArrangementOutputPayload,
  TeacherScheduleOutputPayload,
  WorkflowKind,
} from "../src/types/index.ts";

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
        title: `Validation API ${workflowKind} (${seedVariant})`,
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

async function callValidate(
  adapter: LocalDemoPersistenceAdapter,
  workspaceId: string,
  expectedVersion: number,
  principal: AccessPrincipal = DEMO_PRINCIPAL
) {
  const handlers = createWorkspaceValidationHandlers({
    adapter,
    resolvePrincipal: () => principal,
  });
  const res = await handlers.POST(
    new Request(`http://localhost/api/v1/workspaces/${workspaceId}/validate`, {
      method: "POST",
      body: JSON.stringify({ expectedVersion }),
    }),
    { params: Promise.resolve({ workspaceId }) }
  );
  return { status: res.status, body: await res.json() };
}

function buildStubSchedule<TKind extends WorkflowKind>(
  workspaceId: string,
  versionNumber: number,
  workflowKind: TKind,
  output: GeneratedSchedule<TKind>["output"]
): GeneratedSchedule<TKind> {
  return {
    id: `33333333-0000-4000-8000-00000000000${versionNumber}`,
    workspaceId,
    versionNumber,
    workflowKind,
    status: "completed",
    output,
    assignments: [],
    hardConstraintsPassed: true,
    softScore: 100,
    explanations: ["Test schedule fixture"],
    metadata: {
      solverVersion: SOLVER_VERSION,
      algorithm: "cp37-test-fixture",
      durationMs: 1,
      iterations: 1,
      timedOut: false,
      constraintSetHash: "test-hash",
      aiAssisted: false,
      generatedBy: DEMO_USER_ID,
      generatedAt: "2026-12-20T06:00:00.000Z",
    },
  };
}

test("CP-37 reports MISSING_INPUT_DATASET and UNCONFIRMED_CONSTRAINTS with actionable explanations", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const repo = createWorkspaceRepository(adapter);
  const ws = await createTestWorkspace(adapter, "course-planner", false);

  const pendingConstraint: ConstraintRule = {
    id: "11111111-1111-4111-8111-111111111111",
    workspaceId: ws.id,
    workflowKind: "course-planner",
    code: "SYS_ROOM_CAPACITY",
    category: "capacity",
    label: "Pending capacity rule",
    severity: "hard",
    parameters: {},
    sourceType: "ai_interpreted",
    confirmationStatus: "pending_confirmation",
    confirmedBy: null,
    confirmedAt: null,
    isEnabled: false,
  };
  await repo.update(DEMO_PRINCIPAL, ws.id, 1, {
    constraints: [pendingConstraint],
  });

  const { status, body } = await callValidate(adapter, ws.id, 2);
  assert.equal(status, 200);
  assert.equal(body.data.status, "VALIDATION_FAILED");
  assert.equal(body.data.workspaceVersion, 3);
  assert.equal(body.data.report.isValid, false);

  const codes = new Set(body.data.report.findings.map((f: { ruleCode: string }) => f.ruleCode));
  assert.equal(codes.has("MISSING_INPUT_DATASET"), true);
  assert.equal(codes.has("UNCONFIRMED_CONSTRAINTS"), true);

  for (const finding of body.data.report.findings) {
    assert.equal(finding.explanation.length > 0, true);
    assert.equal(Array.isArray(finding.entityRefs), true);
  }
});

test("CP-37 validates CBCS Course Planner input conflicts, valid schedule, and schedule conflicts", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const repo = createWorkspaceRepository(adapter);

  // 1. Input conflict preset
  const conflictWs = await createTestWorkspace(adapter, "course-planner", true, "conflict");
  const conflictRes = await callValidate(adapter, conflictWs.id, conflictWs.currentVersion);
  assert.equal(conflictRes.status, 200);
  assert.equal(conflictRes.body.data.report.isValid, false);
  const conflictCodes = new Set(
    conflictRes.body.data.report.findings.map((f: { ruleCode: string }) => f.ruleCode)
  );
  assert.equal(conflictCodes.has("SYS_ROOM_CAPACITY"), true);
  assert.equal(conflictCodes.has("SYS_ROOM_CAPABILITY"), true);
  assert.equal(conflictCodes.has("CBCS_COURSE_UNPLACED"), true);

  // 2. Standard preset + generated schedule -> passes
  const validWs = await createTestWorkspace(adapter, "course-planner", true, "standard");
  const standardSeed = getWorkflowSeedPreset("course-planner", "standard");
  const generated = generateCbcsSchedule({
    workspaceId: validWs.id,
    versionNumber: validWs.currentVersion,
    input: standardSeed.inputPayload,
    constraints: standardSeed.constraints,
    generatedBy: DEMO_USER_ID,
    generatedAt: "2026-12-20T06:00:00.000Z",
  });
  await repo.update(DEMO_PRINCIPAL, validWs.id, validWs.currentVersion, {
    schedule: generated.schedule,
  });

  const validRes = await callValidate(adapter, validWs.id, validWs.currentVersion + 1);
  assert.equal(validRes.status, 200);
  assert.equal(validRes.body.data.status, "VALIDATED");
  assert.equal(validRes.body.data.report.isValid, true);

  // 3. Deliberate overlap & capacity violation on generated CBCS schedule
  const p0 = generated.schedule.output.placements[0]!;
  const badRoom = standardSeed.inputPayload.rooms.find((r) => r.capacity < p0.enrolledCount)!;
  await repo.update(DEMO_PRINCIPAL, validWs.id, validRes.body.data.workspaceVersion, {
    schedule: {
      ...generated.schedule,
      output: {
        ...generated.schedule.output,
        placements: [
          { ...p0, roomId: badRoom.id },
          { ...generated.schedule.output.placements[1]!, roomId: badRoom.id, slotId: p0.slotId },
        ],
      },
    },
  });
  const schedErrRes = await callValidate(
    adapter,
    validWs.id,
    validRes.body.data.workspaceVersion + 1
  );
  const schedCodes = new Set(
    schedErrRes.body.data.report.findings.map((f: { ruleCode: string }) => f.ruleCode)
  );
  assert.equal(schedErrRes.body.data.report.isValid, false);
  assert.equal(schedCodes.has("SYS_ROOM_CAPACITY"), true);
  assert.equal(schedCodes.has("SYS_ROOM_TIME_OVERLAP"), true);
});

test("CP-37 validates Exam Seating input conflicts, valid seating, and seating conflicts", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const repo = createWorkspaceRepository(adapter);

  const conflictWs = await createTestWorkspace(adapter, "exam-seating", true, "conflict");
  const conflictRes = await callValidate(adapter, conflictWs.id, conflictWs.currentVersion);
  assert.equal(conflictRes.body.data.report.isValid, false);
  assert.equal(
    conflictRes.body.data.report.findings.some(
      (f: { ruleCode: string }) => f.ruleCode === "EXAM_ROOM_CAPACITY_EXCEEDED"
    ),
    true
  );

  const validWs = await createTestWorkspace(adapter, "exam-seating", true, "standard");
  const seed = getWorkflowSeedPreset("exam-seating", "standard");
  const generated = generateExamSeating({
    workspaceId: validWs.id,
    versionNumber: validWs.currentVersion,
    input: seed.inputPayload,
    constraints: seed.constraints,
    generatedBy: DEMO_USER_ID,
    generatedAt: "2026-12-20T06:00:00.000Z",
  });
  await repo.update(DEMO_PRINCIPAL, validWs.id, validWs.currentVersion, {
    schedule: generated.schedule,
  });

  const validRes = await callValidate(adapter, validWs.id, validWs.currentVersion + 1);
  assert.equal(validRes.body.data.status, "VALIDATED");
  assert.equal(validRes.body.data.report.isValid, true);

  // Blocked seat + duplicate seat assignment conflict
  const hallA = seed.inputPayload.rooms[0]!;
  const blockedSeat = hallA.seats.find((s) => s.isBlocked)!;
  const allocations = [...generated.schedule.output.allocations];
  allocations[0] = {
    ...allocations[0]!,
    roomId: hallA.id,
    seatId: blockedSeat.id,
    seatLabel: blockedSeat.label,
  };
  allocations[1] = {
    ...allocations[1]!,
    roomId: allocations[2]!.roomId,
    seatId: allocations[2]!.seatId,
    seatLabel: allocations[2]!.seatLabel,
  };
  await repo.update(DEMO_PRINCIPAL, validWs.id, validRes.body.data.workspaceVersion, {
    schedule: {
      ...generated.schedule,
      output: {
        ...generated.schedule.output,
        allocations,
      },
    },
  });

  const badRes = await callValidate(adapter, validWs.id, validRes.body.data.workspaceVersion + 1);
  const badCodes = new Set(
    badRes.body.data.report.findings.map((f: { ruleCode: string }) => f.ruleCode)
  );
  assert.equal(badRes.body.data.report.isValid, false);
  assert.equal(badCodes.has("EXAM_SEAT_BLOCKED"), true);
  assert.equal(badCodes.has("EXAM_SEAT_UNIQUE"), true);
});

test("CP-37 validates Student Arrangement conflicts (skills, uniqueness, excluded, team size) and valid pods", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const repo = createWorkspaceRepository(adapter);

  const conflictWs = await createTestWorkspace(adapter, "student-arrangement", true, "conflict");
  const conflictRes = await callValidate(adapter, conflictWs.id, conflictWs.currentVersion);
  assert.equal(conflictRes.body.data.report.isValid, false);
  assert.equal(
    conflictRes.body.data.report.findings.some(
      (f: { ruleCode: string }) => f.ruleCode === "STU_REQUIRED_SKILL_COVERAGE"
    ),
    true
  );

  // Valid arrangement
  const validWs = await createTestWorkspace(adapter, "student-arrangement", true, "standard");
  const seed = getWorkflowSeedPreset("student-arrangement", "standard");
  const s = seed.inputPayload.students;
  const validOutput: StudentArrangementOutputPayload = {
    workflowKind: "student-arrangement",
    teams: [
      {
        teamId: "44444444-0000-4000-8000-000000000001",
        teamLabel: "Pod A",
        memberStudentIds: [s[0]!.id, s[1]!.id, s[2]!.id, s[3]!.id],
        coveredSkills: ["frontend", "backend"],
        missingSkills: [],
        isLocked: false,
      },
      {
        teamId: "44444444-0000-4000-8000-000000000002",
        teamLabel: "Pod B",
        memberStudentIds: [s[4]!.id, s[5]!.id, s[6]!.id, s[7]!.id],
        coveredSkills: ["frontend", "backend"],
        missingSkills: [],
        isLocked: false,
      },
      {
        teamId: "44444444-0000-4000-8000-000000000003",
        teamLabel: "Pod C",
        memberStudentIds: [s[8]!.id, s[9]!.id, s[10]!.id, s[11]!.id],
        coveredSkills: ["frontend", "backend"],
        missingSkills: [],
        isLocked: false,
      },
    ],
    unassignedStudentIds: [],
  };
  await repo.update(DEMO_PRINCIPAL, validWs.id, validWs.currentVersion, {
    schedule: buildStubSchedule(
      validWs.id,
      validWs.currentVersion,
      "student-arrangement",
      validOutput
    ),
  });
  const validRes = await callValidate(adapter, validWs.id, validWs.currentVersion + 1);
  assert.equal(validRes.body.data.report.isValid, true);

  // Duplicate student + oversized team + unassigned student
  const badOutput: StudentArrangementOutputPayload = {
    workflowKind: "student-arrangement",
    teams: [
      {
        teamId: "44444444-0000-4000-8000-000000000001",
        teamLabel: "Oversized Pod",
        memberStudentIds: [s[0]!.id, s[1]!.id, s[2]!.id, s[3]!.id, s[4]!.id],
        coveredSkills: ["frontend", "backend"],
        missingSkills: [],
        isLocked: false,
      },
      {
        teamId: "44444444-0000-4000-8000-000000000002",
        teamLabel: "Duplicate Member Pod",
        memberStudentIds: [s[0]!.id, s[5]!.id, s[6]!.id],
        coveredSkills: ["frontend", "backend"],
        missingSkills: [],
        isLocked: false,
      },
    ],
    unassignedStudentIds: [s[7]!.id],
  };
  await repo.update(DEMO_PRINCIPAL, validWs.id, validRes.body.data.workspaceVersion, {
    schedule: buildStubSchedule(
      validWs.id,
      validRes.body.data.workspaceVersion,
      "student-arrangement",
      badOutput
    ),
  });
  const badRes = await callValidate(adapter, validWs.id, validRes.body.data.workspaceVersion + 1);
  const badCodes = new Set(
    badRes.body.data.report.findings.map((f: { ruleCode: string }) => f.ruleCode)
  );
  assert.equal(badRes.body.data.report.isValid, false);
  assert.equal(badCodes.has("STU_TEAM_SIZE_MAX"), true);
  assert.equal(badCodes.has("STU_STUDENT_UNIQUE"), true);
  assert.equal(badCodes.has("STU_STUDENT_UNASSIGNED"), true);
});

test("CP-37 validates Teacher Schedule conflicts (workload, unavailability, overlaps) and valid timetable", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const repo = createWorkspaceRepository(adapter);

  const conflictWs = await createTestWorkspace(adapter, "teacher-schedule", true, "conflict");
  const conflictRes = await callValidate(adapter, conflictWs.id, conflictWs.currentVersion);
  const conflictCodes = new Set(
    conflictRes.body.data.report.findings.map((f: { ruleCode: string }) => f.ruleCode)
  );
  assert.equal(conflictRes.body.data.report.isValid, false);
  assert.equal(conflictCodes.has("TCH_MAX_WEEKLY_HOURS"), true);
  assert.equal(conflictCodes.has("TCH_FACULTY_UNAVAILABLE"), true);

  const validWs = await createTestWorkspace(adapter, "teacher-schedule", true, "standard");
  const seed = getWorkflowSeedPreset("teacher-schedule", "standard");
  const [r1, r2, r3, r4] = seed.inputPayload.requirements;
  const [rm1, rm2] = seed.inputPayload.rooms;
  const [s0, s1, s2, s3, s4, s5] = seed.inputPayload.timeSlots;

  const validOutput: TeacherScheduleOutputPayload = {
    workflowKind: "teacher-schedule",
    assignments: [
      {
        assignmentId: "55555555-0000-4000-8000-000000000001",
        requirementId: r1!.id,
        facultyId: r1!.facultyId,
        courseCode: r1!.courseCode,
        classGroup: r1!.classGroup,
        roomId: rm1!.id,
        slotId: s0!.id,
        isLocked: false,
      },
      {
        assignmentId: "55555555-0000-4000-8000-000000000002",
        requirementId: r1!.id,
        facultyId: r1!.facultyId,
        courseCode: r1!.courseCode,
        classGroup: r1!.classGroup,
        roomId: rm1!.id,
        slotId: s1!.id,
        isLocked: false,
      },
      {
        assignmentId: "55555555-0000-4000-8000-000000000003",
        requirementId: r2!.id,
        facultyId: r2!.facultyId,
        courseCode: r2!.courseCode,
        classGroup: r2!.classGroup,
        roomId: rm2!.id,
        slotId: s2!.id,
        isLocked: false,
      },
      {
        assignmentId: "55555555-0000-4000-8000-000000000004",
        requirementId: r3!.id,
        facultyId: r3!.facultyId,
        courseCode: r3!.courseCode,
        classGroup: r3!.classGroup,
        roomId: rm1!.id,
        slotId: s3!.id,
        isLocked: false,
      },
      {
        assignmentId: "55555555-0000-4000-8000-000000000005",
        requirementId: r3!.id,
        facultyId: r3!.facultyId,
        courseCode: r3!.courseCode,
        classGroup: r3!.classGroup,
        roomId: rm1!.id,
        slotId: s2!.id,
        isLocked: false,
      },
      {
        assignmentId: "55555555-0000-4000-8000-000000000006",
        requirementId: r4!.id,
        facultyId: r4!.facultyId,
        courseCode: r4!.courseCode,
        classGroup: r4!.classGroup,
        roomId: rm2!.id,
        slotId: s4!.id,
        isLocked: false,
      },
      {
        assignmentId: "55555555-0000-4000-8000-000000000007",
        requirementId: r4!.id,
        facultyId: r4!.facultyId,
        courseCode: r4!.courseCode,
        classGroup: r4!.classGroup,
        roomId: rm2!.id,
        slotId: s5!.id,
        isLocked: false,
      },
    ],
    unscheduledRequirementIds: [],
  };
  await repo.update(DEMO_PRINCIPAL, validWs.id, validWs.currentVersion, {
    schedule: buildStubSchedule(
      validWs.id,
      validWs.currentVersion,
      "teacher-schedule",
      validOutput
    ),
  });
  const validRes = await callValidate(adapter, validWs.id, validWs.currentVersion + 1);
  assert.equal(validRes.body.data.status, "VALIDATED");
  assert.equal(validRes.body.data.report.isValid, true);

  // Faculty overlap + unavailable slot + unscheduled requirement
  const badOutput: TeacherScheduleOutputPayload = {
    workflowKind: "teacher-schedule",
    assignments: [
      {
        assignmentId: "55555555-0000-4000-8000-000000000011",
        requirementId: r1!.id,
        facultyId: r1!.facultyId,
        courseCode: r1!.courseCode,
        classGroup: r1!.classGroup,
        roomId: rm1!.id,
        slotId: s5!.id, // FAC-101 unavailable on WED
        isLocked: false,
      },
      {
        assignmentId: "55555555-0000-4000-8000-000000000012",
        requirementId: r2!.id,
        facultyId: r2!.facultyId,
        courseCode: r2!.courseCode,
        classGroup: r2!.classGroup,
        roomId: rm2!.id,
        slotId: s5!.id, // same faculty (FAC-101) & slot s5
        isLocked: false,
      },
    ],
    unscheduledRequirementIds: [r4!.id],
  };
  await repo.update(DEMO_PRINCIPAL, validWs.id, validRes.body.data.workspaceVersion, {
    schedule: buildStubSchedule(
      validWs.id,
      validRes.body.data.workspaceVersion,
      "teacher-schedule",
      badOutput
    ),
  });
  const badRes = await callValidate(adapter, validWs.id, validRes.body.data.workspaceVersion + 1);
  const badCodes = new Set(
    badRes.body.data.report.findings.map((f: { ruleCode: string }) => f.ruleCode)
  );
  assert.equal(badRes.body.data.report.isValid, false);
  assert.equal(badCodes.has("TCH_FACULTY_UNAVAILABLE"), true);
  assert.equal(badCodes.has("TCH_FACULTY_OVERLAP"), true);
  assert.equal(badCodes.has("TCH_REQUIREMENT_UNSCHEDULED"), true);
});

test("CP-37 enforces optimistic concurrency (409), UUID validation (422), and auth/institution access (401/403)", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const ws = await createTestWorkspace(adapter, "course-planner", true, "standard");

  // 409 stale version
  const conflictRes = await callValidate(adapter, ws.id, 99);
  assert.equal(conflictRes.status, 409);
  assert.equal(conflictRes.body.error.code, "VERSION_CONFLICT");

  // 422 invalid workspace UUID
  const invalidIdRes = await callValidate(adapter, "not-a-uuid", 1);
  assert.equal(invalidIdRes.status, 422);
  assert.equal(invalidIdRes.body.error.code, "VALIDATION_FAILED");

  // 401 unauthenticated
  const unauthRes = await callValidate(adapter, ws.id, ws.currentVersion, {
    isAuthenticated: false,
    isDemoMode: false,
  });
  assert.equal(unauthRes.status, 401);

  // 404 wrong institution (tenant isolation filters cross-institution lookups)
  const otherInstRes = await callValidate(adapter, ws.id, ws.currentVersion, {
    isAuthenticated: true,
    isDemoMode: false,
    userId: DEMO_USER_ID,
    institutionId: "99999999-9999-4999-8999-999999999999",
    role: "admin",
  });
  assert.equal(otherInstRes.status, 404);

  // 403 non-owner viewer within same institution
  const viewerRes = await callValidate(adapter, ws.id, ws.currentVersion, {
    isAuthenticated: true,
    isDemoMode: false,
    userId: "88888888-8888-4888-8888-888888888888",
    institutionId: DEMO_INSTITUTION_ID,
    role: "viewer",
  });
  assert.equal(viewerRes.status, 403);
  assert.equal(viewerRes.body.error.code, "FORBIDDEN");

  // Owner check succeeds cleanly via item handler
  const itemHandlers = createWorkspaceItemHandlers({
    adapter,
    resolvePrincipal: () => ({
      isAuthenticated: true,
      isDemoMode: false,
      userId: DEMO_USER_ID,
      institutionId: DEMO_INSTITUTION_ID,
      role: "admin",
    }),
  });
  const itemRes = await itemHandlers.GET(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}`),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(itemRes.status, 200);
});
