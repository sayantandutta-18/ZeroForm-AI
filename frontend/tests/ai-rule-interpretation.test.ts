import assert from "node:assert/strict";
import test from "node:test";
import {
  LocalDemoPersistenceAdapter,
  type AccessPrincipal,
  type AiModelAdapter,
} from "../src/server/adapters/index.ts";
import {
  createWorkspaceConstraintHandlers,
  createWorkspacesCollectionHandlers,
} from "../src/server/http/index.ts";
import { createServerServices } from "../src/server/services/index.ts";
import type { WorkflowKind } from "../src/types/index.ts";

const DEMO_PRINCIPAL: AccessPrincipal = {
  isAuthenticated: false,
  isDemoMode: true,
};

async function createWorkspace(adapter: LocalDemoPersistenceAdapter, workflowKind: WorkflowKind) {
  const workspaces = createWorkspacesCollectionHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const res = await workspaces.POST(
    new Request("http://localhost/api/v1/workspaces", {
      method: "POST",
      body: JSON.stringify({ workflowKind, title: `CP-46 ${workflowKind}` }),
    })
  );
  assert.equal(res.status, 201);
  return (await res.json()).data.workspace as { id: string; currentVersion: number };
}

test("CP-46 interprets clear rules via AI adapter into pending constraints with sourceText, confidence, and explicit confirmation", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const ws = await createWorkspace(adapter, "course-planner");

  const mockAi: AiModelAdapter = {
    providerName: "mock-gemini",
    modelName: "gemini-2.5-flash",
    getStatus: () => ({
      provider: "mock",
      configured: true,
      enabled: true,
      model: "gemini-2.5-flash",
    }),
    async generateStructuredJson() {
      return {
        provider: "mock",
        model: "gemini-2.5-flash",
        rawText: "{}",
        latencyMs: 5,
        parsedJson: {
          rules: [
            {
              code: "CBCS_CREDIT_MAX",
              category: "credits",
              label: "Cap student term credits at 22",
              severity: "hard",
              parameters: { limit: 22 },
              confidence: 0.94,
            },
          ],
        },
      };
    },
  };

  const handlers = createWorkspaceConstraintHandlers({
    getServices: () => createServerServices({ adapter, aiAdapter: mockAi }),
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });

  const instruction = "Students must never take more than 22 credits in one term.";
  const interpretRes = await handlers.interpretPOST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/constraints/interpret`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: ws.currentVersion,
        instruction,
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(interpretRes.status, 200);
  const body = await interpretRes.json();
  assert.equal(body.data.interpretationStatus, "proposed");
  assert.equal(body.data.usedAiProvider, true);
  assert.equal(body.data.requiresConfirmation, true);

  const proposal = body.data.proposedConstraints[0];
  assert.equal(proposal.code, "CBCS_CREDIT_MAX");
  assert.equal(proposal.sourceType, "ai_interpreted");
  assert.equal(proposal.sourceText, instruction);
  assert.equal(proposal.confidence, 0.94);
  assert.equal(proposal.confirmationStatus, "pending_confirmation");
  assert.equal(proposal.isEnabled, false);

  // User confirms proposal before generation
  const confirmRes = await handlers.confirmPOST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/constraints/confirm`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: body.data.workspaceVersion,
        constraintId: proposal.id,
        confirmationStatus: "confirmed",
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(confirmRes.status, 200);
  const confirmBody = await confirmRes.json();
  assert.equal(confirmBody.data.constraints[0].confirmationStatus, "confirmed");
  assert.equal(confirmBody.data.constraints[0].isEnabled, true);
});

test("CP-46 handles ambiguous, self-contradictory, cross-rule contradictory, unsupported, and malformed AI instructions", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const ws = await createWorkspace(adapter, "course-planner");
  const handlers = createWorkspaceConstraintHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });

  // 1. Self-contradictory numeric bounds ("minimum 24 credits and maximum 18 credits")
  const selfContraRes = await handlers.interpretPOST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/constraints/interpret`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: ws.currentVersion,
        instruction: "Require minimum 24 credits and maximum 18 credits per term.",
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(selfContraRes.status, 200);
  const selfContraBody = await selfContraRes.json();
  assert.equal(selfContraBody.data.interpretationStatus, "contradictory");
  assert.equal(selfContraBody.data.proposedConstraints.length, 0);
  assert.equal(selfContraBody.data.contradictionReason.includes("24"), true);

  // 2. Propose & confirm a MIN 20 credit rule, then submit MAX 16 -> cross-rule contradiction
  const minRes = await handlers.interpretPOST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/constraints/interpret`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: selfContraBody.data.workspaceVersion,
        instruction: "Set minimum 20 credits for core term load.",
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  const minBody = await minRes.json();
  assert.equal(minBody.data.interpretationStatus, "proposed");
  const minRuleId = minBody.data.proposedConstraints[0].id as string;

  const crossContraRes = await handlers.interpretPOST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/constraints/interpret`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: minBody.data.workspaceVersion,
        instruction: "Set maximum 16 credits per term.",
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  const crossContraBody = await crossContraRes.json();
  assert.equal(crossContraBody.data.interpretationStatus, "contradictory");
  assert.deepEqual(crossContraBody.data.conflictingConstraintIds, [minRuleId]);
  assert.equal(crossContraBody.data.proposedConstraints.length, 0);

  // 3. Ambiguous AI response (confidence < 0.6) flags clarificationPrompt & remains disabled
  const lowConfAi: AiModelAdapter = {
    providerName: "mock",
    modelName: "mock",
    getStatus: () => ({ provider: "mock", configured: true, enabled: true, model: "mock" }),
    async generateStructuredJson() {
      return {
        provider: "mock",
        model: "mock",
        rawText: "{}",
        latencyMs: 2,
        parsedJson: {
          rules: [
            {
              code: "CBCS_BALANCED_DAY_SPREAD",
              category: "timing",
              label: "Maybe keep classes evenly spread",
              severity: "soft",
              parameters: { maxPerDay: 3 },
              confidence: 0.42,
            },
          ],
        },
      };
    },
  };
  const aiHandlers = createWorkspaceConstraintHandlers({
    getServices: () => createServerServices({ adapter, aiAdapter: lowConfAi }),
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const ambigRes = await aiHandlers.interpretPOST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/constraints/interpret`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: minBody.data.workspaceVersion,
        instruction: "Maybe balance classes nicely across days.",
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  const ambigBody = await ambigRes.json();
  assert.equal(ambigBody.data.interpretationStatus, "ambiguous");
  assert.equal(ambigBody.data.proposedConstraints[0].confirmationStatus, "pending_confirmation");
  assert.equal(ambigBody.data.proposedConstraints[0].isEnabled, false);

  // 4. Unsupported instruction -> explicit unsupported without saving rule
  const unsupportedRes = await handlers.interpretPOST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/constraints/interpret`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: ambigBody.data.workspaceVersion,
        instruction: "Grade student essays automatically before assigning rooms.",
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  const unsupportedBody = await unsupportedRes.json();
  assert.equal(unsupportedBody.data.interpretationStatus, "unsupported");
  assert.equal(unsupportedBody.data.proposedConstraints.length, 0);

  // 5. Malformed AI JSON schema -> 502 AI_PROVIDER_ERROR
  const brokenAi: AiModelAdapter = {
    providerName: "mock",
    modelName: "mock",
    getStatus: () => ({ provider: "mock", configured: true, enabled: true, model: "mock" }),
    async generateStructuredJson() {
      return {
        provider: "mock",
        model: "mock",
        rawText: "{}",
        latencyMs: 2,
        parsedJson: { rules: [{ code: "X", unexpectedField: true }] },
      };
    },
  };
  const brokenHandlers = createWorkspaceConstraintHandlers({
    getServices: () => createServerServices({ adapter, aiAdapter: brokenAi }),
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const brokenRes = await brokenHandlers.interpretPOST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/constraints/interpret`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: ambigBody.data.workspaceVersion,
        instruction: "Cap credits at 22.",
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(brokenRes.status, 502);
  assert.equal((await brokenRes.json()).error.code, "AI_PROVIDER_ERROR");
});
