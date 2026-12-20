import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  buildWorkspaceCreationRedirectHref,
  isWorkspaceInputMode,
  WORKSPACE_INPUT_MODES,
} from "../src/lib/workspace-creation.ts";
import { LocalDemoPersistenceAdapter } from "../src/server/adapters/persistence.local.ts";
import { createServerServices } from "../src/server/services/index.ts";
import { WORKFLOW_KINDS } from "../src/types/index.ts";

test("CP-15 defines all 3 input modes (sample, import, manual) and builds safe redirect URLs", () => {
  assert.deepEqual(
    WORKSPACE_INPUT_MODES.map((m) => m.id),
    ["sample", "import", "manual"]
  );
  assert.equal(isWorkspaceInputMode("sample"), true);
  assert.equal(isWorkspaceInputMode("import"), true);
  assert.equal(isWorkspaceInputMode("manual"), true);
  assert.equal(isWorkspaceInputMode("invalid"), false);

  const href = buildWorkspaceCreationRedirectHref("exam-seating", "ws-123", "sample");
  assert.equal(href, "/workspace/exam-seating?workspaceId=ws-123&inputMode=sample");
});

test("CP-15 creates persisted workspaces across all 4 workflows for sample and blank modes", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const services = createServerServices({ adapter });
  const ctx = {
    principal: { isAuthenticated: false, isDemoMode: true },
    requestId: "test-cp15",
  };

  for (const workflowKind of WORKFLOW_KINDS) {
    const seeded = await services.workspaces.createWorkspace(ctx, {
      workflowKind,
      title: `Sample ${workflowKind} Plan`,
      loadDemoSeed: true,
    });
    assert.equal(seeded.workspace.workflowKind, workflowKind);
    assert.ok(seeded.currentVersionSnapshot?.inputDataset);

    const blank = await services.workspaces.createWorkspace(ctx, {
      workflowKind,
      title: `Manual ${workflowKind} Plan`,
      loadDemoSeed: false,
    });
    assert.equal(blank.workspace.workflowKind, workflowKind);
    assert.equal(blank.currentVersionSnapshot?.inputDataset, null);
  }

  const all = await services.workspaces.listWorkspaces(ctx);
  assert.equal(all.length, 8);
});

test("WorkspaceCreationWizard stays decoupled from server adapters and secrets", () => {
  const wizardSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src", "components", "dashboard", "WorkspaceCreationWizard.tsx"),
    "utf8"
  );
  assert.equal(wizardSrc.includes("@/server"), false);
  assert.equal(wizardSrc.includes("env.server"), false);
});
