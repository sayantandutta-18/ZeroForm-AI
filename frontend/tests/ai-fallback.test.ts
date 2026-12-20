import assert from "node:assert/strict";
import test from "node:test";
import {
  DisabledAiProviderAdapter,
  LocalDemoPersistenceAdapter,
  type AccessPrincipal,
} from "../src/server/adapters/index.ts";
import {
  createHealthHandlers,
  createWorkspaceConstraintHandlers,
  createWorkspaceExportHandlers,
  createWorkspaceExtractionHandlers,
  createWorkspaceGenerationHandlers,
  createWorkspaceImportHandlers,
  createWorkspaceItemHandlers,
  createWorkspaceValidationHandlers,
  createWorkspacesCollectionHandlers,
} from "../src/server/http/index.ts";
import { getWorkflowSeedPreset } from "../src/server/seeds/index.ts";
import {
  DocumentExtractionService,
  InterpretationService,
  StructuredAiDocumentExtractor,
  StructuredAiRuleInterpreter,
  createServerServices,
} from "../src/server/services/index.ts";
import type { WorkflowKind } from "../src/types/index.ts";

const DEMO_PRINCIPAL: AccessPrincipal = {
  isAuthenticated: false,
  isDemoMode: true,
};

const VALID_PDF_B64 = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n", "utf8").toString("base64");

test("CP-48 clearly labels AI-dependent features as unavailable while keeping deterministic features always available", async () => {
  const prevProvider = process.env.AI_PROVIDER;
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.AI_PROVIDER = "none";
  delete process.env.GEMINI_API_KEY;

  try {
    const healthHandlers = createHealthHandlers();
    const res = await healthHandlers.GET(new Request("http://localhost/api/v1/health"));
    assert.equal(res.status, 200);
    const body = await res.json();

    assert.equal(body.data.ai.enabled, false);
    assert.equal(body.data.ai.capabilities.documentExtraction.available, false);
    assert.equal(body.data.ai.capabilities.documentExtraction.status, "unavailable");
    assert.equal(
      body.data.ai.capabilities.documentExtraction.fallbackPaths.includes("csv_import"),
      true
    );
    assert.equal(body.data.ai.capabilities.ruleInterpretation.status, "degraded_deterministic");
    assert.equal(body.data.ai.capabilities.deterministicValidation.available, true);
    assert.equal(body.data.ai.capabilities.deterministicGeneration.available, true);
    assert.equal(body.data.ai.capabilities.deterministicExports.available, true);
  } finally {
    if (prevProvider === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = prevProvider;
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
  }
});

test("CP-48 completes all four workflows cleanly when AI provider is disabled using sample, CSV, manual, and deterministic fallbacks", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const disabledAi = new DisabledAiProviderAdapter("GEMINI_API_KEY not set");

  const services = createServerServices({
    adapter,
    aiAdapter: disabledAi,
  });
  const sharedDeps = {
    adapter,
    getServices: () => services,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  };

  const collection = createWorkspacesCollectionHandlers(sharedDeps);
  const items = createWorkspaceItemHandlers(sharedDeps);
  const imports = createWorkspaceImportHandlers(sharedDeps);
  const extractions = createWorkspaceExtractionHandlers(sharedDeps);
  const constraints = createWorkspaceConstraintHandlers(sharedDeps);
  const generator = createWorkspaceGenerationHandlers(sharedDeps);
  const validator = createWorkspaceValidationHandlers(sharedDeps);
  const exporter = createWorkspaceExportHandlers(sharedDeps);

  const sampleCsvByWorkflow: Record<WorkflowKind, string> = {
    "course-planner": "code,title,credits\nCS101,Foundations of Computing,4",
    "exam-seating": "candidate_number,course_code\nCAND-101,CS301",
    "student-arrangement": "student_number,display_name\nSTU-DEMO-001,Demo Learner 01",
    "teacher-schedule": "faculty_code,display_name\nFAC-101,Prof. Demo Alpha",
  };

  for (const kind of [
    "course-planner",
    "exam-seating",
    "student-arrangement",
    "teacher-schedule",
  ] as const) {
    // 1. Create workspace with sample seed
    const createRes = await collection.POST(
      new Request("http://localhost/api/v1/workspaces", {
        method: "POST",
        body: JSON.stringify({
          workflowKind: kind,
          title: `CP-48 Fallback ${kind}`,
          loadDemoSeed: true,
        }),
      })
    );
    assert.equal(createRes.status, 201);
    let version = (await createRes.json()).data.workspace.currentVersion as number;
    const workspaceId = (
      await (
        await collection.GET(new Request(`http://localhost/api/v1/workspaces?workflowKind=${kind}`))
      ).json()
    ).data.workspaces.find((w: { title: string }) => w.title === `CP-48 Fallback ${kind}`)
      .id as string;

    // 2. Document extraction returns non-blocking fallback instead of crashing
    const extractRes = await extractions.POST(
      new Request(`http://localhost/api/v1/workspaces/${workspaceId}/extractions`, {
        method: "POST",
        body: JSON.stringify({
          expectedVersion: version,
          fileName: "scan.pdf",
          mimeType: "application/pdf",
          base64Content: VALID_PDF_B64,
        }),
      }),
      { params: Promise.resolve({ workspaceId }) }
    );
    assert.equal(extractRes.status, 200);
    const extractBody = await extractRes.json();
    assert.equal(extractBody.data.extractionStatus, "ai_unavailable_fallback");
    assert.equal(extractBody.data.fallbackAvailable, true);
    version = extractBody.data.workspaceVersion;

    // 3. CSV import works cleanly as fallback
    const csvRes = await imports.POST(
      new Request(`http://localhost/api/v1/workspaces/${workspaceId}/imports`, {
        method: "POST",
        body: JSON.stringify({
          expectedVersion: version,
          fileName: "fallback.csv",
          mimeType: "text/csv",
          content: sampleCsvByWorkflow[kind],
        }),
      }),
      { params: Promise.resolve({ workspaceId }) }
    );
    assert.equal(csvRes.status, 201);
    version = (await csvRes.json()).data.workspaceVersion;

    // 4. Rule interpretation falls back deterministically with explicit label
    const ruleRes = await constraints.interpretPOST(
      new Request(`http://localhost/api/v1/workspaces/${workspaceId}/constraints/interpret`, {
        method: "POST",
        body: JSON.stringify({
          expectedVersion: version,
          instruction: "Ensure room capacity fits enrolled class size cleanly.",
        }),
      }),
      { params: Promise.resolve({ workspaceId }) }
    );
    assert.equal(ruleRes.status, 200);
    const ruleBody = await ruleRes.json();
    assert.equal(ruleBody.data.usedAiProvider, false);
    assert.equal(ruleBody.data.aiFeatureAvailable, false);
    assert.equal(typeof ruleBody.data.fallbackNotice, "string");
    version = ruleBody.data.workspaceVersion;

    // 5. Manual dataset save / confirmation works without AI
    const seed = getWorkflowSeedPreset(kind, "standard");
    const patchRes = await items.PATCH(
      new Request(`http://localhost/api/v1/workspaces/${workspaceId}`, {
        method: "PATCH",
        body: JSON.stringify({
          expectedVersion: version,
          inputPayload: seed.inputPayload,
          changeSummary: "Manual fallback dataset confirmation",
        }),
      }),
      { params: Promise.resolve({ workspaceId }) }
    );
    assert.equal(patchRes.status, 200);
    version = (await patchRes.json()).data.workspace.currentVersion;

    // 6. Deterministic generation, validation, and CSV export all succeed without AI
    const genRes = await generator.POST(
      new Request(`http://localhost/api/v1/workspaces/${workspaceId}/generate`, {
        method: "POST",
        body: JSON.stringify({ expectedVersion: version }),
      }),
      { params: Promise.resolve({ workspaceId }) }
    );
    assert.equal(genRes.status, 200);
    const genBody = await genRes.json();
    assert.equal(genBody.data.status, "GENERATED");
    version = genBody.data.workspaceVersion;

    const valRes = await validator.POST(
      new Request(`http://localhost/api/v1/workspaces/${workspaceId}/validate`, {
        method: "POST",
        body: JSON.stringify({ expectedVersion: version }),
      }),
      { params: Promise.resolve({ workspaceId }) }
    );
    assert.equal(valRes.status, 200);
    const valBody = await valRes.json();
    assert.equal(valBody.data.status, "VALIDATED");
    assert.equal(valBody.data.report.isValid, true);
    version = valBody.data.workspaceVersion;

    const exportRes = await exporter.POST(
      new Request(`http://localhost/api/v1/workspaces/${workspaceId}/exports`, {
        method: "POST",
        body: JSON.stringify({ expectedVersion: version, format: "csv" }),
      }),
      { params: Promise.resolve({ workspaceId }) }
    );
    assert.equal(exportRes.status, 200);
    assert.equal((await exportRes.json()).data.rowCount > 0, true);
  }
});

test("CP-48 gracefully degrades even if AI_DISABLED is thrown by wired structured AI ports", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const disabledAi = new DisabledAiProviderAdapter("Runtime outage fallback check");
  const wsService = createServerServices({ adapter }).workspaces;
  const created = await wsService.createWorkspace(
    { principal: DEMO_PRINCIPAL, requestId: "req-cp48-degrade" },
    { workflowKind: "course-planner", title: "Degrade Gracefully" }
  );

  const repo = createServerServices({ adapter }).repository;
  const extractionSvc = new DocumentExtractionService(
    repo,
    new StructuredAiDocumentExtractor(disabledAi)
  );
  const extractResult = await extractionSvc.extractDocument(
    { principal: DEMO_PRINCIPAL, requestId: "req-cp48-ex" },
    created.workspace.id,
    {
      expectedVersion: created.workspace.currentVersion,
      fileName: "doc.pdf",
      mimeType: "application/pdf",
      bytes: Buffer.from("%PDF-1.7\n"),
    }
  );
  assert.equal(extractResult.extractionStatus, "ai_unavailable_fallback");
  assert.equal(extractResult.fallbackAvailable, true);

  const interpretSvc = new InterpretationService(repo, new StructuredAiRuleInterpreter(disabledAi));
  const interpretResult = await interpretSvc.interpretInstruction(
    { principal: DEMO_PRINCIPAL, requestId: "req-cp48-in" },
    created.workspace.id,
    {
      expectedVersion: created.workspace.currentVersion,
      instruction: "Cap credits at 20 per term.",
    }
  );
  assert.equal(interpretResult.usedAiProvider, false);
  assert.equal(interpretResult.aiFeatureAvailable, false);
  assert.equal(interpretResult.proposedConstraints[0]?.code, "MAX_CREDITS_LIMIT");
});
