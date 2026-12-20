import assert from "node:assert/strict";
import test from "node:test";
import {
  constraintRuleSchema,
  validateWithSchema,
  workflowInputPayloadSchema,
} from "../src/schemas/index.ts";
import { LocalDemoPersistenceAdapter, type AccessPrincipal } from "../src/server/adapters/index.ts";
import { createWorkspaceRepository } from "../src/server/repositories/index.ts";
import {
  getAllWorkflowSeedPresets,
  getWorkflowSeedPreset,
  seedDemoWorkspacesIfEmpty,
} from "../src/server/seeds/index.ts";
import { WORKFLOW_KINDS } from "../src/types/index.ts";

const DEMO_PRINCIPAL: AccessPrincipal = {
  isAuthenticated: false,
  isDemoMode: true,
};

test("CP-29 all synthetic seed presets across 4 workflows validate against Zod schemas", () => {
  const presets = getAllWorkflowSeedPresets();
  assert.equal(presets.length, 8);

  for (const kind of WORKFLOW_KINDS) {
    const standard = getWorkflowSeedPreset(kind, "standard");
    const conflict = getWorkflowSeedPreset(kind, "conflict");
    assert.equal(standard.expectedConflicts.length, 0);
    assert.equal(conflict.expectedConflicts.length > 0, true);
  }

  for (const preset of presets) {
    const inputCheck = validateWithSchema(workflowInputPayloadSchema, preset.inputPayload);
    assert.equal(
      inputCheck.ok,
      true,
      `Seed input failed schema validation for ${preset.workflowKind}/${preset.variant}`
    );

    for (const rule of preset.constraints) {
      const ruleCheck = validateWithSchema(constraintRuleSchema, rule);
      assert.equal(
        ruleCheck.ok,
        true,
        `Seed constraint failed schema validation for ${preset.workflowKind}/${preset.variant}`
      );
    }
  }
});

test("CP-29 seed datasets contain zero real-world personal data patterns", () => {
  const serialized = JSON.stringify(getAllWorkflowSeedPresets());
  assert.equal(/@(?:gmail|yahoo|outlook|hotmail)\./i.test(serialized), false);
  assert.equal(/\b\d{10}\b/.test(serialized), false);
  assert.equal(/\b\d{3}-\d{2}-\d{4}\b/.test(serialized), false);
});

test("CP-29 seedDemoWorkspacesIfEmpty populates all 4 workflows idempotently", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const repo = createWorkspaceRepository(adapter);

  const firstRun = await seedDemoWorkspacesIfEmpty(repo, DEMO_PRINCIPAL);
  assert.equal(firstRun.length, 4);

  const listed = await repo.list(DEMO_PRINCIPAL);
  assert.equal(listed.length, 4);
  assert.deepEqual(new Set(listed.map((w) => w.workflowKind)), new Set(WORKFLOW_KINDS));

  const secondRun = await seedDemoWorkspacesIfEmpty(repo, DEMO_PRINCIPAL);
  assert.equal(secondRun.length, 0);
  assert.equal((await repo.list(DEMO_PRINCIPAL)).length, 4);
});
