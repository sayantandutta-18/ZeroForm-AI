import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { buildExamSeatingView, toggleExamSeatBlocked } from "../src/lib/exam-seating-client.ts";
import { LocalDemoPersistenceAdapter } from "../src/server/adapters/persistence.local.ts";
import { createServerServices } from "../src/server/services/index.ts";
import type { ExamSeatingInputPayload } from "../src/types/index.ts";

test("CP-66 builds room grids, toggles blocked seats, and identifies unseated candidates", () => {
  const payload: ExamSeatingInputPayload = {
    workflowKind: "exam-seating",
    session: {
      id: "10000000-0000-4000-8000-000000000001",
      code: "MID-2026",
      title: "Midterm",
      examDate: "2026-10-15",
      startTime: "09:30",
      endTime: "12:30",
    },
    policy: {
      enforceCohortAlternation: true,
      enforceCourseSeparation: true,
      minimumSeatGap: 0,
    },
    candidates: [
      {
        id: "20000000-0000-4000-8000-000000000001",
        candidateNumber: "EX-101",
        displayName: "Candidate One",
        cohort: "CSE-A",
        courseCode: "CS201",
      },
      {
        id: "20000000-0000-4000-8000-000000000002",
        candidateNumber: "EX-102",
        displayName: "Candidate Two",
        cohort: "ECE-B",
        courseCode: "EC204",
      },
    ],
    rooms: [
      {
        id: "30000000-0000-4000-8000-000000000001",
        code: "EXAM-A",
        name: "Hall A",
        rows: 1,
        columns: 2,
        seats: [
          {
            id: "40000000-0000-4000-8000-000000000001",
            roomId: "30000000-0000-4000-8000-000000000001",
            label: "A1",
            row: 1,
            column: 1,
            isBlocked: false,
          },
          {
            id: "40000000-0000-4000-8000-000000000002",
            roomId: "30000000-0000-4000-8000-000000000001",
            label: "A2",
            row: 1,
            column: 2,
            isBlocked: false,
          },
        ],
      },
    ],
  };

  const blockedPayload = toggleExamSeatBlocked(
    payload,
    "30000000-0000-4000-8000-000000000001",
    "40000000-0000-4000-8000-000000000002"
  );
  assert.equal(blockedPayload.rooms[0]?.seats[1]?.isBlocked, true);

  const view = buildExamSeatingView(
    blockedPayload,
    [
      {
        assignmentId: "50000000-0000-4000-8000-000000000001",
        candidateId: "20000000-0000-4000-8000-000000000001",
        candidateNumber: "EX-101",
        roomId: "30000000-0000-4000-8000-000000000001",
        seatId: "40000000-0000-4000-8000-000000000001",
        seatLabel: "A1",
        isLocked: false,
      },
    ],
    ["20000000-0000-4000-8000-000000000002"]
  );

  assert.equal(view.usableSeats, 1);
  assert.equal(view.blockedSeats, 1);
  assert.equal(view.seatedCount, 1);
  assert.equal(view.unseatedCount, 1);
  assert.equal(view.unseatedCandidates[0]?.candidateNumber, "EX-102");
});

test("CP-66 executes end-to-end exam seating with blocked seats, capacity limits, and export", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const services = createServerServices({ adapter });
  const ctx = {
    principal: { isAuthenticated: false, isDemoMode: true },
    requestId: "test-cp66-e2e",
  };

  const created = await services.workspaces.createWorkspace(ctx, {
    workflowKind: "exam-seating",
    title: "Exam Seating E2E",
    loadDemoSeed: true,
  });

  const payload = created.currentVersionSnapshot?.inputDataset?.payload;
  assert.ok(payload && payload.workflowKind === "exam-seating");

  // Block enough seats in both rooms so at least 1 candidate becomes unseated due to capacity
  let modified: ExamSeatingInputPayload = payload;
  for (const room of modified.rooms) {
    for (const seat of room.seats.slice(0, Math.max(0, room.seats.length - 1))) {
      if (!seat.isBlocked) {
        modified = toggleExamSeatBlocked(modified, room.id, seat.id);
      }
    }
  }

  const saved = await services.workspaces.saveDraft(ctx, created.workspace.id, {
    expectedVersion: created.workspace.currentVersion,
    reason: "manual_save",
    inputPayload: modified,
    changeSummary: "Blocked seats to test capacity limit",
  });

  const generated = await services.generation.generateScheduleResult(ctx, created.workspace.id, {
    expectedVersion: saved.workspace.currentVersion,
    preserveLockedAssignments: true,
    maxIterations: 10000,
    timeoutMs: 5000,
  });
  assert.equal(generated.schedule.workflowKind, "exam-seating");
  assert.ok(generated.schedule.output.workflowKind === "exam-seating");
  assert.ok(generated.schedule.output.unseatedCandidateIds.length > 0);

  // Verify no blocked seat received an allocation
  const blockedSeatIds = new Set(
    modified.rooms.flatMap((r) => r.seats.filter((s) => s.isBlocked).map((s) => s.id))
  );
  for (const alloc of generated.schedule.output.allocations) {
    assert.equal(blockedSeatIds.has(alloc.seatId), false);
  }

  // Restore standard seed, generate, validate, and export CSV
  const restored = await services.workspaces.saveDraft(ctx, created.workspace.id, {
    expectedVersion: generated.workspaceVersion,
    reason: "manual_save",
    inputPayload: payload,
    changeSummary: "Restored full room capacity",
  });
  const fullGen = await services.generation.generateScheduleResult(ctx, created.workspace.id, {
    expectedVersion: restored.workspace.currentVersion,
    preserveLockedAssignments: false,
    maxIterations: 10000,
    timeoutMs: 5000,
  });
  assert.equal(fullGen.status, "GENERATED");

  const csvExport = await services.exports.exportWorkspace(ctx, created.workspace.id, {
    expectedVersion: fullGen.workspaceVersion,
    format: "csv",
  });
  assert.equal(csvExport.format, "csv");
  assert.ok(csvExport.content.length > 0);
});

test("CP-66 exam seating helpers and workbench remain decoupled from server modules", () => {
  const clientSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src", "lib", "exam-seating-client.ts"),
    "utf8"
  );
  const uiSrc = fs.readFileSync(
    path.resolve(
      process.cwd(),
      "src",
      "components",
      "workspace",
      "ExamSeatingInteractiveWorkbench.tsx"
    ),
    "utf8"
  );
  assert.equal(clientSrc.includes("@/server"), false);
  assert.equal(uiSrc.includes("@/server"), false);
  assert.equal(uiSrc.includes("env.server"), false);
});
