import assert from "node:assert/strict";
import test from "node:test";
import {
  GeminiAiProviderAdapter,
  LocalDemoPersistenceAdapter,
  type AccessPrincipal,
  type AiModelAdapter,
} from "../src/server/adapters/index.ts";
import {
  createWorkspaceExtractionHandlers,
  createWorkspacesCollectionHandlers,
} from "../src/server/http/index.ts";
import { createServerServices } from "../src/server/services/index.ts";
import type { WorkflowKind } from "../src/types/index.ts";

const DEMO_PRINCIPAL: AccessPrincipal = {
  isAuthenticated: false,
  isDemoMode: true,
};

const VALID_PDF_B64 = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n", "utf8").toString("base64");

async function createWorkspace(adapter: LocalDemoPersistenceAdapter, workflowKind: WorkflowKind) {
  const workspaces = createWorkspacesCollectionHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const res = await workspaces.POST(
    new Request("http://localhost/api/v1/workspaces", {
      method: "POST",
      body: JSON.stringify({ workflowKind, title: `CP-45 ${workflowKind}` }),
    })
  );
  assert.equal(res.status, 201);
  return (await res.json()).data.workspace as { id: string; currentVersion: number };
}

test("CP-45 extracts schema-valid JSON via AI adapter and flags low-confidence fields for review", async () => {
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
          records: [
            {
              recordType: "course-planner",
              pageNumber: 1,
              rawPayload: { Code: "CS101", Title: "Intro Computing", Credits: "4" },
              normalizedPayload: {
                code: "CS101",
                title: "Intro Computing",
                credits: 4,
                departmentCode: "CSE",
              },
              confidence: 0.95,
            },
            {
              recordType: "course-planner",
              pageNumber: 2,
              rawPayload: { Code: "CS20?", Title: "Systems Scan", Credits: "3?" },
              normalizedPayload: {
                code: "CS200",
                title: "Systems Scan",
                credits: 3,
              },
              confidence: 0.85,
              fieldConfidences: {
                code: 0.52,
                credits: 0.61,
              },
            },
          ],
        },
      };
    },
  };

  const handlers = createWorkspaceExtractionHandlers({
    getServices: () => createServerServices({ adapter, aiAdapter: mockAi }),
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });

  const res = await handlers.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/extractions`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: ws.currentVersion,
        fileName: "catalog.pdf",
        mimeType: "application/pdf",
        base64Content: VALID_PDF_B64,
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );

  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.data.extractionStatus, "needs_review");
  assert.equal(body.data.usedAiProvider, true);
  assert.equal(body.data.lowConfidenceCount, 1);
  assert.equal(body.data.records[0].requiresReview, false);
  assert.equal(body.data.records[1].requiresReview, true);
  assert.deepEqual(body.data.records[1].lowConfidenceFields, ["code", "credits"]);
});

test("CP-45 rejects malformed JSON, hallucinated fields, wrong workflow type, and missing required data", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const ws = await createWorkspace(adapter, "student-arrangement");

  // 1. Malformed non-JSON string from Gemini transport -> 502 AI_PROVIDER_ERROR
  const malformedGemini = new GeminiAiProviderAdapter({
    apiKey: "AIzaSySyntheticTestKeyForStructuredExtraction99",
    fetchFn: async () =>
      Response.json({
        candidates: [{ content: { parts: [{ text: "not valid json {{" }] } }],
      }),
  });
  const malformedHandlers = createWorkspaceExtractionHandlers({
    getServices: () => createServerServices({ adapter, aiAdapter: malformedGemini }),
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const malformedRes = await malformedHandlers.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/extractions`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: ws.currentVersion,
        fileName: "roster.pdf",
        mimeType: "application/pdf",
        base64Content: VALID_PDF_B64,
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(malformedRes.status, 502);
  assert.equal((await malformedRes.json()).error.code, "AI_PROVIDER_ERROR");

  // Helper for injecting parsed JSON failure payloads
  async function submitAiJson(parsedJson: unknown) {
    const mockAi: AiModelAdapter = {
      providerName: "mock",
      modelName: "mock",
      getStatus: () => ({ provider: "mock", configured: true, enabled: true, model: "mock" }),
      async generateStructuredJson() {
        return {
          provider: "mock",
          model: "mock",
          rawText: JSON.stringify(parsedJson),
          parsedJson,
          latencyMs: 2,
        };
      },
    };
    const handlers = createWorkspaceExtractionHandlers({
      getServices: () => createServerServices({ adapter, aiAdapter: mockAi }),
      resolvePrincipal: () => DEMO_PRINCIPAL,
    });
    return handlers.POST(
      new Request(`http://localhost/api/v1/workspaces/${ws.id}/extractions`, {
        method: "POST",
        body: JSON.stringify({
          expectedVersion: ws.currentVersion,
          fileName: "roster.pdf",
          mimeType: "application/pdf",
          base64Content: VALID_PDF_B64,
        }),
      }),
      { params: Promise.resolve({ workspaceId: ws.id }) }
    );
  }

  // 2. Hallucinated extra/demographic attribute -> rejected by strict schema
  const hallucinatedRes = await submitAiJson({
    records: [
      {
        recordType: "student-arrangement",
        rawPayload: { student: "ST-1" },
        normalizedPayload: {
          studentNumber: "ST-1",
          displayName: "Demo Student",
          hallucinatedGender: "inferred",
        },
        confidence: 0.9,
      },
    ],
  });
  assert.equal(hallucinatedRes.status, 502);
  assert.equal((await hallucinatedRes.json()).error.code, "AI_PROVIDER_ERROR");

  // 3. Missing required field (missing displayName) -> rejected
  const missingFieldRes = await submitAiJson({
    records: [
      {
        recordType: "student-arrangement",
        rawPayload: { student: "ST-1" },
        normalizedPayload: {
          studentNumber: "ST-1",
        },
        confidence: 0.9,
      },
    ],
  });
  assert.equal(missingFieldRes.status, 502);
  assert.equal((await missingFieldRes.json()).error.code, "AI_PROVIDER_ERROR");

  // 4. Cross-workflow recordType mismatch -> rejected
  const wrongTypeRes = await submitAiJson({
    records: [
      {
        recordType: "exam-seating",
        rawPayload: { cand: "C1" },
        normalizedPayload: {
          candidateNumber: "C1",
          courseCode: "CS101",
        },
        confidence: 0.9,
      },
    ],
  });
  assert.equal(wrongTypeRes.status, 502);
  assert.equal((await wrongTypeRes.json()).error.code, "AI_PROVIDER_ERROR");
});
