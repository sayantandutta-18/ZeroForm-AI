import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  DOMAIN_CONTRACT_VERSION,
  type ApiErrorResponse,
  type ApiSuccessResponse,
  type GeneratedSchedule,
  type ValidationReport,
  type WorkflowInputPayload,
  type WorkflowKind,
  type WorkflowOutputPayload,
  type Workspace,
} from "../src/types/index.ts";

function summarizeWorkflowInput(payload: WorkflowInputPayload): string {
  switch (payload.workflowKind) {
    case "course-planner":
      return `${payload.academicTerm}:${payload.courses.length}`;
    case "student-arrangement":
      return `${payload.cohortLabel}:${payload.students.length}`;
    case "exam-seating":
      return `${payload.session.code}:${payload.candidates.length}`;
    case "teacher-schedule":
      return `${payload.academicTerm}:${payload.faculty.length}`;
  }
}

function summarizeWorkflowOutput(payload: WorkflowOutputPayload): number {
  switch (payload.workflowKind) {
    case "course-planner":
      return payload.placements.length;
    case "student-arrangement":
      return payload.teams.length;
    case "exam-seating":
      return payload.allocations.length;
    case "teacher-schedule":
      return payload.assignments.length;
  }
}

test("CP-22 domain types compile and support exhaustive workflow discrimination", () => {
  assert.equal(DOMAIN_CONTRACT_VERSION, "1.0.0");

  const workspace: Workspace<"course-planner"> = {
    id: "11111111-1111-4111-8111-111111111111",
    institutionId: "22222222-2222-4222-8222-222222222222",
    ownerUserId: "33333333-3333-4333-8333-333333333333",
    workflowKind: "course-planner",
    title: "Fall 2026 CBCS Timetable",
    status: "GENERATED",
    currentVersion: 2,
    publishedVersion: null,
    isDemo: true,
    createdAt: "2026-12-20T06:00:00.000Z",
    updatedAt: "2026-12-20T06:30:00.000Z",
    archivedAt: null,
  };

  const sampleInput: WorkflowInputPayload = {
    workflowKind: "exam-seating",
    session: {
      id: "44444444-4444-4444-8444-444444444444",
      code: "ENDSEM-CS-01",
      title: "Algorithms End Semester",
      examDate: "2026-12-22",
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

  const sampleSchedule: GeneratedSchedule<"course-planner"> = {
    id: "55555555-5555-4555-8555-555555555555",
    workspaceId: workspace.id,
    versionNumber: 2,
    workflowKind: "course-planner",
    status: "completed",
    output: {
      workflowKind: "course-planner",
      totalCreditsPlanned: 20,
      placements: [],
      unplacedCourseIds: [],
    },
    assignments: [],
    hardConstraintsPassed: true,
    softScore: 95,
    explanations: ["All hard constraints satisfied."],
    metadata: {
      solverVersion: "0.1.0",
      algorithm: "deterministic-greedy-backtrack",
      durationMs: 12,
      iterations: 4,
      timedOut: false,
      constraintSetHash: "sha256:demo",
      aiAssisted: false,
      generatedBy: workspace.ownerUserId,
      generatedAt: "2026-12-20T06:30:00.000Z",
    },
  };

  const report: ValidationReport = {
    id: "66666666-6666-4666-8666-666666666666",
    workspaceId: workspace.id,
    versionNumber: 2,
    validatorVersion: "0.1.0",
    isValid: true,
    hardViolationCount: 0,
    softWarningCount: 0,
    findings: [],
    validatedAt: "2026-12-20T06:30:01.000Z",
  };

  const okEnvelope: ApiSuccessResponse<{ workspace: Workspace<"course-planner"> }> = {
    data: { workspace },
    meta: { requestId: "req-1", contractVersion: DOMAIN_CONTRACT_VERSION },
  };

  const errEnvelope: ApiErrorResponse = {
    error: {
      code: "VERSION_CONFLICT",
      message: "Workspace version is stale.",
      details: [{ field: "expectedVersion", reason: "Expected 2 but received 1" }],
      requestId: "req-2",
    },
  };

  const allKinds: readonly WorkflowKind[] = [
    "course-planner",
    "student-arrangement",
    "exam-seating",
    "teacher-schedule",
  ];

  assert.equal(allKinds.length, 4);
  assert.equal(summarizeWorkflowInput(sampleInput), "ENDSEM-CS-01:0");
  assert.equal(summarizeWorkflowOutput(sampleSchedule.output), 0);
  assert.equal(report.isValid, true);
  assert.equal(okEnvelope.meta.contractVersion, "1.0.0");
  assert.equal(errEnvelope.error.code, "VERSION_CONFLICT");
});

test("CP-22 src/types files contain no unsafe any types or server/UI imports", () => {
  const typesDir = path.resolve(process.cwd(), "src", "types");
  const files = fs.readdirSync(typesDir).filter((file) => file.endsWith(".ts"));
  assert.equal(files.length >= 4, true);

  for (const file of files) {
    const source = fs.readFileSync(path.join(typesDir, file), "utf8");
    assert.equal(/\bany\b/.test(source), false, `Found disallowed "any" in src/types/${file}`);
    assert.equal(
      /@\/(?:app|components|features|server|lib\/env\.server)/.test(source),
      false,
      `src/types/${file} must not import UI or server layers`
    );
  }
});
