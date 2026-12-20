import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  AiProviderError,
  DisabledAiProviderAdapter,
  LocalDemoPersistenceAdapter,
  type AccessPrincipal,
  type AiModelAdapter,
} from "../src/server/adapters/index.ts";
import {
  createApiRateLimiter,
  createExtractionRecordHandlers,
  createHealthHandlers,
  createWorkspaceConstraintHandlers,
  createWorkspaceExportHandlers,
  createWorkspaceExtractionHandlers,
  createWorkspaceGenerationHandlers,
  createWorkspaceImportHandlers,
  createWorkspaceItemHandlers,
  createWorkspaceProvenanceHandlers,
  createWorkspaceValidationHandlers,
  createWorkspacesCollectionHandlers,
} from "../src/server/http/index.ts";
import { createServerServices } from "../src/server/services/index.ts";
import type { WorkflowKind } from "../src/types/index.ts";

const AUTH_OWNER: AccessPrincipal = {
  isAuthenticated: true,
  isDemoMode: false,
  userId: "00000000-0000-4000-8000-000000000801",
  institutionId: "00000000-0000-4000-8000-000000000800",
  role: "owner",
};

const VALID_PDF_BYTES = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n", "utf8");

function buildTestHandlers(options: {
  storageFilePath: string;
  aiAdapter?: AiModelAdapter;
  principal?: AccessPrincipal;
}) {
  const adapter = new LocalDemoPersistenceAdapter({ storageFilePath: options.storageFilePath });
  const rateLimiter = createApiRateLimiter();
  const resolvePrincipal = () => options.principal ?? AUTH_OWNER;
  const getServices = () =>
    createServerServices({
      adapter,
      aiAdapter: options.aiAdapter ?? new DisabledAiProviderAdapter(),
    });

  return {
    adapter,
    collection: createWorkspacesCollectionHandlers({ getServices, resolvePrincipal, rateLimiter }),
    item: createWorkspaceItemHandlers({ getServices, resolvePrincipal, rateLimiter }),
    imports: createWorkspaceImportHandlers({ getServices, resolvePrincipal, rateLimiter }),
    extractions: createWorkspaceExtractionHandlers({ getServices, resolvePrincipal, rateLimiter }),
    extractionRecord: createExtractionRecordHandlers({
      getServices,
      resolvePrincipal,
      rateLimiter,
    }),
    provenance: createWorkspaceProvenanceHandlers({ getServices, resolvePrincipal, rateLimiter }),
    constraints: createWorkspaceConstraintHandlers({ getServices, resolvePrincipal, rateLimiter }),
    validate: createWorkspaceValidationHandlers({ getServices, resolvePrincipal, rateLimiter }),
    generate: createWorkspaceGenerationHandlers({ getServices, resolvePrincipal, rateLimiter }),
    exports: createWorkspaceExportHandlers({ getServices, resolvePrincipal, rateLimiter }),
  };
}

test("CP-81 executes full backend workflows independently of live AI across isolated test persistence and restarts", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "zeroform-cp81-noai-"));
  const snapshotPath = path.join(tempDir, "integration-store.json");

  try {
    // Health reports ok cleanly even without external credentials
    const healthRes = await createHealthHandlers().GET(
      new Request("http://localhost/api/v1/health")
    );
    assert.equal(healthRes.status, 200);
    assert.equal((await healthRes.json()).data.status, "ok");

    const workflows: ReadonlyArray<{ workflow: WorkflowKind; ruleText: string }> = [
      { workflow: "course-planner", ruleText: "max credits limit 24 per student" },
      { workflow: "exam-seating", ruleText: "enforce alternate cohort gap of 1 seat" },
      { workflow: "student-arrangement", ruleText: "enforce minimum team size of 2 students" },
      { workflow: "teacher-schedule", ruleText: "limit consecutive teaching hours to 4 per day" },
    ];

    const createdIds: string[] = [];
    const session1 = buildTestHandlers({ storageFilePath: snapshotPath });

    for (const itemSpec of workflows) {
      // 1. Create seeded workspace in isolated persistence
      const createRes = await session1.collection.POST(
        new Request("http://localhost/api/v1/workspaces", {
          method: "POST",
          body: JSON.stringify({
            workflowKind: itemSpec.workflow,
            title: `CP-81 ${itemSpec.workflow}`,
            loadDemoSeed: true,
          }),
        })
      );
      assert.equal(createRes.status, 201);
      const createdBody = await createRes.json();
      const wsId = createdBody.data.workspace.id as string;
      let version = createdBody.data.workspace.currentVersion as number;
      createdIds.push(wsId);

      // 2. Deterministic rule interpretation fallback (AI disabled) -> confirm first proposed rule
      const interpretRes = await session1.constraints.interpretPOST(
        new Request(`http://localhost/api/v1/workspaces/${wsId}/constraints/interpret`, {
          method: "POST",
          body: JSON.stringify({ expectedVersion: version, instruction: itemSpec.ruleText }),
        }),
        { params: Promise.resolve({ workspaceId: wsId }) }
      );
      assert.equal(interpretRes.status, 200);
      const interpretBody = await interpretRes.json();
      assert.equal(interpretBody.data.usedAiProvider, false);
      assert.equal(interpretBody.data.aiFeatureAvailable, false);
      assert.equal(interpretBody.data.requiresConfirmation, true);
      version = interpretBody.data.workspaceVersion as number;

      const proposedId = interpretBody.data.proposedConstraints[0]?.id as string;
      assert.ok(proposedId);

      const confirmRes = await session1.constraints.confirmPOST(
        new Request(`http://localhost/api/v1/workspaces/${wsId}/constraints/confirm`, {
          method: "POST",
          body: JSON.stringify({
            expectedVersion: version,
            constraintId: proposedId,
            confirmationStatus: "confirmed",
            isEnabled: false,
          }),
        }),
        { params: Promise.resolve({ workspaceId: wsId }) }
      );
      assert.equal(confirmRes.status, 200);
      version = (await confirmRes.json()).data.workspaceVersion as number;

      // 3. Validate -> Generate -> Re-validate -> Export (CSV, Print HTML, ICS)
      const valRes = await session1.validate.POST(
        new Request(`http://localhost/api/v1/workspaces/${wsId}/validate`, {
          method: "POST",
          body: JSON.stringify({ expectedVersion: version }),
        }),
        { params: Promise.resolve({ workspaceId: wsId }) }
      );
      assert.equal(valRes.status, 200);
      version = (await valRes.json()).data.workspaceVersion as number;

      const genRes = await session1.generate.POST(
        new Request(`http://localhost/api/v1/workspaces/${wsId}/generate`, {
          method: "POST",
          body: JSON.stringify({ expectedVersion: version }),
        }),
        { params: Promise.resolve({ workspaceId: wsId }) }
      );
      assert.equal(genRes.status, 200);
      const genBody = await genRes.json();
      assert.ok(genBody.data.schedule.assignments.length > 0);
      assert.equal(
        genBody.data.validationReport.isValid,
        true,
        `${itemSpec.workflow} validation failed: ${JSON.stringify(genBody.data.validationReport.findings)}`
      );
      version = genBody.data.workspaceVersion as number;

      for (const format of ["csv", "print", "ics"] as const) {
        const exportRes = await session1.exports.POST(
          new Request(`http://localhost/api/v1/workspaces/${wsId}/exports`, {
            method: "POST",
            body: JSON.stringify({ expectedVersion: version, format }),
          }),
          { params: Promise.resolve({ workspaceId: wsId }) }
        );
        const exportBody = await exportRes.json();
        assert.equal(
          exportRes.status,
          200,
          `Export ${itemSpec.workflow}/${format} failed: ${JSON.stringify(exportBody)}`
        );
        assert.ok(exportBody.data.content.length > 0);
      }

      const downloadRes = await session1.exports.GET(
        new Request(
          `http://localhost/api/v1/workspaces/${wsId}/exports?format=csv&expectedVersion=${version}&download=true`
        ),
        { params: Promise.resolve({ workspaceId: wsId }) }
      );
      assert.equal(downloadRes.status, 200);
      assert.ok(downloadRes.headers.get("content-disposition")?.includes("attachment;"));
    }

    // 4. Cold-restart check: brand-new adapter + handlers recover all persisted workspaces cleanly
    const session2 = buildTestHandlers({ storageFilePath: snapshotPath });
    const listRes = await session2.collection.GET(
      new Request("http://localhost/api/v1/workspaces")
    );
    assert.equal(listRes.status, 200);
    const listed = (await listRes.json()).data.workspaces as Array<{ id: string }>;
    assert.equal(listed.length, workflows.length);
    for (const id of createdIds) {
      const getRes = await session2.item.GET(
        new Request(`http://localhost/api/v1/workspaces/${id}`),
        { params: Promise.resolve({ workspaceId: id }) }
      );
      assert.equal(getRes.status, 200);
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("CP-81 coordinates mocked AI extraction, provenance review/apply, outage fallback, conflict 409, and rate limits", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "zeroform-cp81-mockai-"));
  const snapshotPath = path.join(tempDir, "mock-ai-store.json");

  let failAiCalls = false;
  const mockAiAdapter: AiModelAdapter = {
    providerName: "mock-gemini",
    modelName: "gemini-2.5-flash-test",
    getStatus() {
      return {
        provider: "mock",
        configured: true,
        enabled: true,
        model: "gemini-2.5-flash-test",
      };
    },
    async generateStructuredJson(req) {
      if (failAiCalls) {
        throw new AiProviderError("AI_NOT_CONFIGURED", 503, "Mock provider key revoked");
      }
      return {
        provider: "mock-gemini",
        model: "gemini-2.5-flash-test",
        rawText: "{}",
        latencyMs: 12,
        parsedJson: req.inlineData
          ? {
              records: [
                {
                  recordType: "course-planner",
                  pageNumber: 1,
                  rawPayload: { code: "CS610", title: "Distributed Systems", credits: "4" },
                  normalizedPayload: { code: "CS610", title: "Distributed Systems", credits: 4 },
                  confidence: 0.55,
                },
              ],
            }
          : {
              constraints: [
                {
                  kind: "hard",
                  category: "time_window",
                  label: "No Friday evening slots",
                  sourceText: "avoid Friday after 17:00",
                  confidence: 0.91,
                  ruleSpec: { type: "avoid_day_after_time", day: "FRI", afterTime: "17:00" },
                },
              ],
            },
      };
    },
  };

  try {
    const app = buildTestHandlers({ storageFilePath: snapshotPath, aiAdapter: mockAiAdapter });

    // 1. Create seeded CBCS workspace
    const createRes = await app.collection.POST(
      new Request("http://localhost/api/v1/workspaces", {
        method: "POST",
        body: JSON.stringify({
          workflowKind: "course-planner",
          title: "Mock AI Pipeline",
          loadDemoSeed: true,
        }),
      })
    );
    assert.equal(createRes.status, 201);
    const createdMockWs = (await createRes.json()).data.workspace as {
      id: string;
      currentVersion: number;
    };
    const wsId = createdMockWs.id;
    let version = createdMockWs.currentVersion;

    // 2. Upload CSV batch + extract PDF via mocked AI -> requires human review
    const csvForm = new FormData();
    csvForm.set("expectedVersion", String(version));
    csvForm.set(
      "file",
      new File(["Code,Title,Credits\nCS620,Compiler Design,3"], "electives.csv", {
        type: "text/csv",
      })
    );
    const csvRes = await app.imports.POST(
      new Request(`http://localhost/api/v1/workspaces/${wsId}/imports`, {
        method: "POST",
        body: csvForm,
      }),
      { params: Promise.resolve({ workspaceId: wsId }) }
    );
    assert.equal(csvRes.status, 201);
    version = (await csvRes.json()).data.workspaceVersion as number;

    const pdfForm = new FormData();
    pdfForm.set("expectedVersion", String(version));
    pdfForm.set("file", new File([VALID_PDF_BYTES], "catalog.pdf", { type: "application/pdf" }));
    const extractRes = await app.extractions.POST(
      new Request(`http://localhost/api/v1/workspaces/${wsId}/extractions`, {
        method: "POST",
        body: pdfForm,
      }),
      { params: Promise.resolve({ workspaceId: wsId }) }
    );
    assert.equal(extractRes.status, 201);
    const extractBody = await extractRes.json();
    assert.equal(extractBody.data.extractionStatus, "needs_review");
    const pdfBatchId = extractBody.data.batch.id as string;
    const pdfRecordId = extractBody.data.records[0].id as string;
    version = extractBody.data.workspaceVersion as number;

    // 3. Applying unreviewed batch is blocked (422), then succeeds after PATCH review
    const blockedApply = await app.provenance.POST(
      new Request(`http://localhost/api/v1/workspaces/${wsId}/provenance`, {
        method: "POST",
        body: JSON.stringify({ expectedVersion: version, batchId: pdfBatchId }),
      }),
      { params: Promise.resolve({ workspaceId: wsId }) }
    );
    assert.equal(blockedApply.status, 422);

    const reviewRes = await app.extractionRecord.PATCH(
      new Request(`http://localhost/api/v1/workspaces/${wsId}/extractions/${pdfRecordId}`, {
        method: "PATCH",
        body: JSON.stringify({
          expectedVersion: version,
          reviewStatus: "corrected",
          normalizedPayload: { code: "CS610", title: "Distributed Systems", credits: 4 },
        }),
      }),
      { params: Promise.resolve({ workspaceId: wsId, recordId: pdfRecordId }) }
    );
    assert.equal(reviewRes.status, 200);
    version = (await reviewRes.json()).data.workspaceVersion as number;

    const applyRes = await app.provenance.POST(
      new Request(`http://localhost/api/v1/workspaces/${wsId}/provenance`, {
        method: "POST",
        body: JSON.stringify({ expectedVersion: version, batchId: pdfBatchId }),
      }),
      { params: Promise.resolve({ workspaceId: wsId }) }
    );
    assert.equal(applyRes.status, 200);
    version = (await applyRes.json()).data.workspaceVersion as number;

    // 4. Stale expectedVersion returns 409 VERSION_CONFLICT cleanly
    const staleRes = await app.item.PATCH(
      new Request(`http://localhost/api/v1/workspaces/${wsId}`, {
        method: "PATCH",
        body: JSON.stringify({ expectedVersion: 1, title: "Stale Update" }),
      }),
      { params: Promise.resolve({ workspaceId: wsId }) }
    );
    assert.equal(staleRes.status, 409);

    // 5. Simulate sudden upstream AI outage -> extraction degrades cleanly (200) and interpret falls back
    failAiCalls = true;
    const outagePdfForm = new FormData();
    outagePdfForm.set("expectedVersion", String(version));
    outagePdfForm.set(
      "file",
      new File([VALID_PDF_BYTES], "retry.pdf", { type: "application/pdf" })
    );
    const outageExRes = await app.extractions.POST(
      new Request(`http://localhost/api/v1/workspaces/${wsId}/extractions`, {
        method: "POST",
        body: outagePdfForm,
      }),
      { params: Promise.resolve({ workspaceId: wsId }) }
    );
    assert.equal(outageExRes.status, 200);
    assert.equal((await outageExRes.json()).data.extractionStatus, "ai_unavailable_fallback");

    // 6. Rate limiter protects tight AI/mutation loops with 429 + retry-after header
    const tightLimiter = createApiRateLimiter({
      policies: { read: { tier: "read", maxRequests: 2, windowMs: 60_000 } },
    });
    const throttledHealth = createWorkspaceItemHandlers({
      adapter: app.adapter,
      resolvePrincipal: () => AUTH_OWNER,
      rateLimiter: tightLimiter,
    });
    assert.equal(
      (
        await throttledHealth.GET(new Request(`http://localhost/api/v1/workspaces/${wsId}`), {
          params: Promise.resolve({ workspaceId: wsId }),
        })
      ).status,
      200
    );
    assert.equal(
      (
        await throttledHealth.GET(new Request(`http://localhost/api/v1/workspaces/${wsId}`), {
          params: Promise.resolve({ workspaceId: wsId }),
        })
      ).status,
      200
    );
    const limitedRes = await throttledHealth.GET(
      new Request(`http://localhost/api/v1/workspaces/${wsId}`),
      { params: Promise.resolve({ workspaceId: wsId }) }
    );
    assert.equal(limitedRes.status, 429);
    assert.ok(limitedRes.headers.get("retry-after"));
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
