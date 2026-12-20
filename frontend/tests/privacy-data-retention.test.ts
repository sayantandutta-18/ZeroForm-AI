import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { LocalDemoPersistenceAdapter, type AccessPrincipal } from "../src/server/adapters/index.ts";
import {
  createHealthHandlers,
  createWorkspaceImportHandlers,
  createWorkspaceItemHandlers,
  createWorkspacesCollectionHandlers,
} from "../src/server/http/index.ts";
import {
  createWorkspaceRepository,
  DEMO_INSTITUTION_ID,
} from "../src/server/repositories/index.ts";
import { getWorkflowSeedPreset } from "../src/server/seeds/index.ts";
import type { WorkflowKind } from "../src/types/index.ts";

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(TEST_DIR, "..", "..");

const OWNER_PRINCIPAL: AccessPrincipal = {
  isAuthenticated: true,
  isDemoMode: false,
  userId: "00000000-0000-4000-8000-000000000701",
  institutionId: DEMO_INSTITUTION_ID,
  role: "owner",
};

const OTHER_TENANT_PRINCIPAL: AccessPrincipal = {
  isAuthenticated: true,
  isDemoMode: false,
  userId: "00000000-0000-4000-8000-000000000799",
  institutionId: "00000000-0000-4000-8000-000000000702",
  role: "owner",
};

test("CP-76 documents privacy/retention behavior and surfaces accurate dataHandling on /api/v1/health", async () => {
  const docPath = path.join(REPO_ROOT, "docs", "05-operations", "PRIVACY_AND_DATA_RETENTION.md");
  assert.ok(fs.existsSync(docPath), "Expected PRIVACY_AND_DATA_RETENTION.md doc");
  const docContent = fs.readFileSync(docPath, "utf8");
  for (const section of [
    "Data Collected & Stored",
    "Synthetic Data in Demo Mode",
    "Data Sent to External AI Providers",
    "Export Behavior",
    "Deletion & Retention Behavior",
  ]) {
    assert.ok(docContent.includes(section), `Missing section: ${section}`);
  }

  const healthRes = await createHealthHandlers().GET(new Request("http://localhost/api/v1/health"));
  assert.equal(healthRes.status, 200);
  const body = (await healthRes.json()).data;
  assert.equal(body.dataHandling.exports.cacheControl, "no-store");
  assert.equal(body.dataHandling.exports.formulaAndXssProtected, true);
  assert.equal(body.dataHandling.aiTransmission.minimizedAndRedacted, true);
  assert.equal(body.dataHandling.aiTransmission.excludesInternalIdsAndSecrets, true);
  assert.equal(body.dataHandling.deletionPolicy.unpublishedCascadeDeletesChildren, true);
  assert.equal(body.dataHandling.deletionPolicy.publishedImmutableRequiresArchive, true);
  assert.equal(body.dataHandling.deletionPolicy.auditTrailDetachedOnDelete, true);
});

test("CP-76 cascades workspace deletion cleanly to snapshots, versions, imports, and detaches audit references", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "zeroform-cp76-"));
  const snapshotFile = path.join(tempDir, "store.json");

  try {
    const adapter = new LocalDemoPersistenceAdapter({ storageFilePath: snapshotFile });
    const repo = createWorkspaceRepository(adapter);

    const collection = createWorkspacesCollectionHandlers({
      adapter,
      resolvePrincipal: () => OWNER_PRINCIPAL,
    });
    const item = createWorkspaceItemHandlers({
      adapter,
      resolvePrincipal: () => OWNER_PRINCIPAL,
    });
    const imports = createWorkspaceImportHandlers({
      adapter,
      resolvePrincipal: () => OWNER_PRINCIPAL,
    });

    // 1. Create workspace and import provenance batch + extraction records
    const createRes = await collection.POST(
      new Request("http://localhost/api/v1/workspaces", {
        method: "POST",
        body: JSON.stringify({ workflowKind: "course-planner", title: "Retention Test Plan" }),
      })
    );
    assert.equal(createRes.status, 201);
    const workspaceId = (await createRes.json()).data.workspace.id as string;

    const importRes = await imports.POST(
      new Request(`http://localhost/api/v1/workspaces/${workspaceId}/imports`, {
        method: "POST",
        body: JSON.stringify({
          expectedVersion: 1,
          fileName: "courses.csv",
          mimeType: "text/csv",
          content: "code,title,credits\nCS101,Intro Computing,4",
        }),
      }),
      { params: Promise.resolve({ workspaceId }) }
    );
    assert.equal(importRes.status, 201);

    // 2. Cross-tenant delete cannot touch or discover workspace
    const crossTenantItem = createWorkspaceItemHandlers({
      adapter,
      resolvePrincipal: () => OTHER_TENANT_PRINCIPAL,
    });
    const crossDel = await crossTenantItem.DELETE(
      new Request(`http://localhost/api/v1/workspaces/${workspaceId}`, { method: "DELETE" }),
      { params: Promise.resolve({ workspaceId }) }
    );
    assert.equal(crossDel.status, 404);

    // 3. Authorized owner delete removes workspace, versions, batches, and extraction records
    const delRes = await item.DELETE(
      new Request(`http://localhost/api/v1/workspaces/${workspaceId}`, { method: "DELETE" }),
      { params: Promise.resolve({ workspaceId }) }
    );
    assert.equal(delRes.status, 200);
    assert.equal((await delRes.json()).data.deleted, true);

    const getAfter = await item.GET(
      new Request(`http://localhost/api/v1/workspaces/${workspaceId}`),
      { params: Promise.resolve({ workspaceId }) }
    );
    assert.equal(getAfter.status, 404);

    // 4. Verify persisted JSON snapshot matches SQL ON DELETE CASCADE + SET NULL semantics
    const rawSnapshot = JSON.parse(fs.readFileSync(snapshotFile, "utf8")) as {
      workspaces: Array<{ id: string }>;
      versions: Array<{ workspaceId: string }>;
      importBatches: Array<{ workspaceId: string }>;
      extractionRecords: Array<{ workspaceId: string }>;
      auditEvents: Array<{ workspaceId: string | null; action: string }>;
    };
    assert.equal(rawSnapshot.workspaces.length, 0);
    assert.equal(rawSnapshot.versions.length, 0);
    assert.equal(rawSnapshot.importBatches.length, 0);
    assert.equal(rawSnapshot.extractionRecords.length, 0);
    assert.ok(rawSnapshot.auditEvents.length >= 2);
    assert.ok(rawSnapshot.auditEvents.every((e) => e.workspaceId === null));
    assert.ok(rawSnapshot.auditEvents.some((e) => e.action === "workspace.deleted"));

    // 5. Published workspace remains protected against deletion (409) without data loss
    const pubWs = await repo.create(OWNER_PRINCIPAL, {
      workflowKind: "exam-seating",
      title: "Published Retention Record",
    });
    await repo.update(OWNER_PRINCIPAL, pubWs.workspace.id, 1, {
      status: "PUBLISHED",
      publishedVersion: 2,
    });
    const pubDel = await item.DELETE(
      new Request(`http://localhost/api/v1/workspaces/${pubWs.workspace.id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ workspaceId: pubWs.workspace.id }) }
    );
    assert.equal(pubDel.status, 409);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("CP-76 seed datasets use synthetic placeholder domains and never embed real secrets", () => {
  const workflows: WorkflowKind[] = [
    "course-planner",
    "exam-seating",
    "student-arrangement",
    "teacher-schedule",
  ];
  for (const wf of workflows) {
    const standard = JSON.stringify(getWorkflowSeedPreset(wf, "standard"));
    const conflict = JSON.stringify(getWorkflowSeedPreset(wf, "conflict"));
    for (const serialized of [standard, conflict]) {
      assert.equal(/AIzaSy|sk_live_|BEGIN PRIVATE KEY/.test(serialized), false);
      assert.equal(/@gmail\.com|@yahoo\.com|@outlook\.com/i.test(serialized), false);
    }
  }
});
