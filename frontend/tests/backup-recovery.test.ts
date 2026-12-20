import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { LocalDemoPersistenceAdapter } from "../src/server/adapters/persistence.local.ts";
import { createServerServices } from "../src/server/services/index.ts";
import { WORKFLOW_KINDS } from "../src/types/index.ts";

const DEMO_CONTEXT = {
  principal: {
    isAuthenticated: false,
    isDemoMode: true,
  },
  requestId: "cp79-rehearsal",
};

test("CP-79 backup and recovery strategy documentation exists with local & postgres procedures", () => {
  const docPath = path.resolve(
    process.cwd(),
    "..",
    "docs",
    "05-operations",
    "BACKUP_AND_RECOVERY.md"
  );
  assert.equal(fs.existsSync(docPath), true, "Missing BACKUP_AND_RECOVERY.md");
  const content = fs.readFileSync(docPath, "utf8");
  assert.equal(content.includes("pg_dump"), true);
  assert.equal(content.includes("pg_restore"), true);
  assert.equal(content.includes("LocalDemoPersistenceAdapter"), true);
  assert.equal(content.includes("loadDemoSeed"), true);
});

test("CP-79 rehearses backup, simulated wipe, restore, and full 4-workflow demo reseed", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "zeroform-cp79-"));
  const liveFile = path.join(tempDir, "live-store.json");
  const backupFile = path.join(tempDir, "backup-store.json");

  try {
    // 1. Seed all 4 workflows into live adapter
    const adapter1 = new LocalDemoPersistenceAdapter({ storageFilePath: liveFile });
    const services1 = createServerServices({ adapter: adapter1 });

    const createdIds: string[] = [];
    for (const kind of WORKFLOW_KINDS) {
      const created = await services1.workspaces.createWorkspace(DEMO_CONTEXT, {
        workflowKind: kind,
        title: `Demo ${kind}`,
        loadDemoSeed: true,
      });
      createdIds.push(created.workspace.id);
    }
    assert.equal(createdIds.length, 4);

    // 2. Take backup copy of persisted snapshot
    assert.equal(fs.existsSync(liveFile), true);
    fs.copyFileSync(liveFile, backupFile);

    // 3. Simulate total loss / wipe of live store
    fs.unlinkSync(liveFile);
    const wipedAdapter = new LocalDemoPersistenceAdapter({ storageFilePath: liveFile });
    const wipedServices = createServerServices({ adapter: wipedAdapter });
    const emptyList = await wipedServices.workspaces.listWorkspaces(DEMO_CONTEXT);
    assert.equal(emptyList.length, 0);

    // 4. Restore from backup and verify all 4 workspaces & datasets return intact
    fs.copyFileSync(backupFile, liveFile);
    const restoredAdapter = new LocalDemoPersistenceAdapter({ storageFilePath: liveFile });
    const restoredServices = createServerServices({ adapter: restoredAdapter });
    const restoredList = await restoredServices.workspaces.listWorkspaces(DEMO_CONTEXT);
    assert.equal(restoredList.length, 4);

    for (const id of createdIds) {
      const detail = await restoredServices.workspaces.getWorkspace(DEMO_CONTEXT, id);
      assert.ok(detail.currentVersionSnapshot?.inputDataset, `Dataset missing for ${id}`);
    }

    // 5. Also verify clean reseed from scratch works deterministically
    const reseedFile = path.join(tempDir, "reseed-store.json");
    const reseedServices = createServerServices({
      adapter: new LocalDemoPersistenceAdapter({ storageFilePath: reseedFile }),
    });
    for (const kind of WORKFLOW_KINDS) {
      const reseeded = await reseedServices.workspaces.createWorkspace(DEMO_CONTEXT, {
        workflowKind: kind,
        title: `Reseeded ${kind}`,
        loadDemoSeed: true,
      });
      assert.ok(reseeded.currentVersionSnapshot?.inputDataset);
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
