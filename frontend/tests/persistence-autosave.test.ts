import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  LocalDemoPersistenceAdapter,
  VersionConflictError,
  type AccessPrincipal,
} from "../src/server/adapters/index.ts";
import {
  DEFAULT_AUTOSAVE_POLICY,
  WorkspaceVersioningManager,
  createWorkspaceRepository,
} from "../src/server/repositories/index.ts";
import { getWorkflowSeedPreset } from "../src/server/seeds/index.ts";

const DEMO_PRINCIPAL: AccessPrincipal = {
  isAuthenticated: false,
  isDemoMode: true,
};

test("CP-30 save, reload, concurrent conflict, and failed-save recovery preserve latest confirmed version", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "zeroform-cp30-"));
  const filePath = path.join(tempDir, "autosave.json");

  try {
    assert.equal(DEFAULT_AUTOSAVE_POLICY.snapshotBeforeGeneration, true);
    assert.equal(DEFAULT_AUTOSAVE_POLICY.debounceMs > 0, true);

    const adapter1 = new LocalDemoPersistenceAdapter({ storageFilePath: filePath });
    const repo1 = createWorkspaceRepository(adapter1);
    const manager1 = new WorkspaceVersioningManager(repo1);

    const preset = getWorkflowSeedPreset("course-planner", "standard");
    const created = await repo1.create(DEMO_PRINCIPAL, {
      workflowKind: "course-planner",
      title: "Autosave Demo Plan",
      initialConstraints: preset.constraints,
    });

    // Save confirmed input payload at v1 -> v2
    const savedV2 = await manager1.saveDraft(DEMO_PRINCIPAL, created.workspace.id, {
      expectedVersion: 1,
      reason: "manual_save",
      inputPayload: preset.inputPayload,
      changeSummary: "Confirmed seed courses",
    });
    assert.equal(savedV2.workspace.currentVersion, 2);
    assert.equal(savedV2.persistence.autosaveStatus, "saved");

    // Pre-generation checkpoint snapshot at v2 -> v3
    const preGenV3 = await manager1.snapshotBeforeGeneration(
      DEMO_PRINCIPAL,
      created.workspace.id,
      2
    );
    assert.equal(preGenV3.workspace.currentVersion, 3);

    // Simulate reload using a fresh adapter/repository instance from disk
    const adapter2 = new LocalDemoPersistenceAdapter({ storageFilePath: filePath });
    const repo2 = createWorkspaceRepository(adapter2);
    const manager2 = new WorkspaceVersioningManager(repo2);

    const recovered = await manager2.recoverLatestConfirmed(DEMO_PRINCIPAL, created.workspace.id);
    assert.equal(recovered.latestSaved.versionNumber, 3);
    assert.equal(recovered.latestSaved.inputDataset?.payload.workflowKind, "course-planner");

    // Concurrent stale write at expectedVersion=2 fails safely without corrupting v3
    await assert.rejects(
      () =>
        manager2.saveDraft(DEMO_PRINCIPAL, created.workspace.id, {
          expectedVersion: 2,
          reason: "autosave",
          title: "Stale Client Overwrite",
        }),
      (err: unknown) => err instanceof VersionConflictError
    );

    const afterConflict = await manager2.recoverLatestConfirmed(
      DEMO_PRINCIPAL,
      created.workspace.id
    );
    assert.equal(afterConflict.workspace.title, "Autosave Demo Plan");
    assert.equal(afterConflict.workspace.currentVersion, 3);

    // Restore v2 non-destructively into v4
    const restoredV4 = await manager2.restoreVersion(
      DEMO_PRINCIPAL,
      created.workspace.id,
      3,
      2,
      "Recovered v2 snapshot"
    );
    assert.equal(restoredV4.workspace.currentVersion, 4);
    assert.equal(restoredV4.workspace.status, "EDITING");
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("CP-30 autosave on a PUBLISHED workspace branches into EDITING without overwriting publishedVersion", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const repo = createWorkspaceRepository(adapter);
  const manager = new WorkspaceVersioningManager(repo);

  const created = await repo.create(DEMO_PRINCIPAL, {
    workflowKind: "exam-seating",
    title: "Published Exam Plan",
  });

  const published = await repo.update(DEMO_PRINCIPAL, created.workspace.id, 1, {
    status: "PUBLISHED",
    publishedVersion: 2,
    changeSummary: "Approved & published",
  });
  assert.equal(published.workspace.publishedVersion, 2);

  const edited = await manager.saveDraft(DEMO_PRINCIPAL, created.workspace.id, {
    expectedVersion: 2,
    reason: "autosave",
    title: "Published Exam Plan (Draft Edits)",
  });
  assert.equal(edited.workspace.currentVersion, 3);
  assert.equal(edited.workspace.status, "EDITING");
  assert.equal(edited.workspace.publishedVersion, 2);

  const recovered = await manager.recoverLatestConfirmed(DEMO_PRINCIPAL, created.workspace.id);
  assert.equal(recovered.latestConfirmed.versionNumber, 2);
  assert.equal(recovered.latestSaved.versionNumber, 3);
});
