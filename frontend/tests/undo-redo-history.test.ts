import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  createUndoRedoState,
  formatVersionHistoryEntries,
  pushUndoRedoState,
  redoState,
  undoState,
} from "../src/lib/history-stack.ts";
import { LocalDemoPersistenceAdapter } from "../src/server/adapters/persistence.local.ts";
import { createServerServices } from "../src/server/services/index.ts";

test("CP-70 supports multi-step undo/redo, clears future on new edit, and enforces maxDepth", () => {
  let state = createUndoRedoState("step-0", 3);
  state = pushUndoRedoState(state, "step-1");
  state = pushUndoRedoState(state, "step-2");
  state = pushUndoRedoState(state, "step-3");
  state = pushUndoRedoState(state, "step-4");

  assert.equal(state.present, "step-4");
  assert.equal(state.past.length, 3);
  assert.deepEqual(state.past, ["step-1", "step-2", "step-3"]);

  state = undoState(state);
  assert.equal(state.present, "step-3");
  assert.deepEqual(state.future, ["step-4"]);

  state = undoState(state);
  assert.equal(state.present, "step-2");
  assert.deepEqual(state.future, ["step-3", "step-4"]);

  state = redoState(state);
  assert.equal(state.present, "step-3");
  assert.deepEqual(state.future, ["step-4"]);

  // Branching edit clears redo stack
  state = pushUndoRedoState(state, "step-3b");
  assert.equal(state.present, "step-3b");
  assert.deepEqual(state.future, []);
});

test("CP-70 orders persisted version history newest-first and restores snapshots cleanly", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const services = createServerServices({ adapter });
  const ctx = {
    principal: { isAuthenticated: false, isDemoMode: true },
    requestId: "test-cp70-history",
  };

  const created = await services.workspaces.createWorkspace(ctx, {
    workflowKind: "course-planner",
    title: "History V1",
    loadDemoSeed: true,
  });

  const savedV3 = await services.workspaces.saveDraft(ctx, created.workspace.id, {
    expectedVersion: created.workspace.currentVersion,
    reason: "manual_save",
    title: "History V3",
    changeSummary: "Renamed workspace to V3",
  });

  const restored = await services.workspaces.restoreVersion(ctx, created.workspace.id, {
    expectedVersion: savedV3.workspace.currentVersion,
    targetVersionNumber: 1,
    reason: "Revert to initial seed",
  });
  assert.equal(restored.workspace.currentVersion, savedV3.workspace.currentVersion + 1);

  const versions = await services.workspaces.listVersions(ctx, created.workspace.id);
  const formatted = formatVersionHistoryEntries(versions);
  assert.ok(formatted.length >= 3);
  assert.ok((formatted[0]?.versionNumber ?? 0) > (formatted[1]?.versionNumber ?? 0));
});

test("CP-70 history stack and panel remain decoupled from server modules", () => {
  const libSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src", "lib", "history-stack.ts"),
    "utf8"
  );
  const panelSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src", "components", "workspace", "UndoRedoAndHistoryPanel.tsx"),
    "utf8"
  );
  assert.equal(libSrc.includes("@/server"), false);
  assert.equal(panelSrc.includes("@/server"), false);
  assert.equal(panelSrc.includes("env.server"), false);
});
