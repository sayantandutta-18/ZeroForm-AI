import assert from "node:assert/strict";
import test from "node:test";
import { SCHEMA_LIMITS } from "../src/schemas/index.ts";
import { LocalDemoPersistenceAdapter, type AccessPrincipal } from "../src/server/adapters/index.ts";
import {
  createWorkspaceExtractionHandlers,
  createWorkspacesCollectionHandlers,
} from "../src/server/http/index.ts";
import { createServerServices, type DocumentExtractorPort } from "../src/server/services/index.ts";

const DEMO_PRINCIPAL: AccessPrincipal = {
  isAuthenticated: false,
  isDemoMode: true,
};

const VALID_PDF_BYTES = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n", "utf8");
const VALID_PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);

async function createWorkspace(adapter: LocalDemoPersistenceAdapter): Promise<string> {
  const workspaces = createWorkspacesCollectionHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const res = await workspaces.POST(
    new Request("http://localhost/api/v1/workspaces", {
      method: "POST",
      body: JSON.stringify({ workflowKind: "course-planner", title: "Extraction Test Plan" }),
    })
  );
  return (await res.json()).data.workspace.id as string;
}

test("CP-36 extracts supported PDF/PNG documents with confidence, provenance, and review flags", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const workspaceId = await createWorkspace(adapter);

  const mockExtractor: DocumentExtractorPort = {
    providerName: "mock-gemini-doc",
    async extractDocument() {
      return {
        records: [
          {
            recordType: "course-planner",
            pageNumber: 1,
            rawPayload: { code: "CS101", credits: "4" },
            normalizedPayload: { code: "CS101", credits: 4 },
            confidence: 0.96,
          },
          {
            recordType: "course-planner",
            pageNumber: 2,
            rawPayload: { code: "CS20?", credits: "?" },
            normalizedPayload: { code: "CS200", credits: 3 },
            confidence: 0.45,
          },
        ],
      };
    },
  };

  const handlers = createWorkspaceExtractionHandlers({
    getServices: () => createServerServices({ adapter, documentExtractor: mockExtractor }),
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });

  // 1. Supported PDF via multipart FormData
  const pdfForm = new FormData();
  pdfForm.set("expectedVersion", "1");
  pdfForm.set("file", new File([VALID_PDF_BYTES], "curriculum.pdf", { type: "application/pdf" }));

  const pdfRes = await handlers.POST(
    new Request(`http://localhost/api/v1/workspaces/${workspaceId}/extractions`, {
      method: "POST",
      body: pdfForm,
    }),
    { params: Promise.resolve({ workspaceId }) }
  );
  assert.equal(pdfRes.status, 201);
  const pdfBody = await pdfRes.json();
  assert.equal(pdfBody.data.extractionStatus, "needs_review");
  assert.equal(pdfBody.data.lowConfidenceCount, 1);
  assert.equal(pdfBody.data.records[0].requiresReview, false);
  assert.equal(pdfBody.data.records[1].requiresReview, true);
  assert.equal(pdfBody.data.records[1].sourceRef.fileName, "curriculum.pdf");
  assert.equal(pdfBody.data.records[1].sourceRef.pageNumber, 2);

  // 2. Supported PNG via JSON base64
  const pngRes = await handlers.POST(
    new Request(`http://localhost/api/v1/workspaces/${workspaceId}/extractions`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: pdfBody.data.workspaceVersion,
        fileName: "timetable-scan.png",
        mimeType: "image/png",
        base64Content: VALID_PNG_BYTES.toString("base64"),
      }),
    }),
    { params: Promise.resolve({ workspaceId }) }
  );
  assert.equal(pngRes.status, 201);
  const pngBody = await pngRes.json();
  assert.equal(pngBody.data.batch.sourceKind, "image");
});

test("CP-36 rejects corrupted, oversized, and unsupported documents, and supports AI fallback", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const workspaceId = await createWorkspace(adapter);

  const handlers = createWorkspaceExtractionHandlers({
    getServices: () => createServerServices({ adapter }),
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });

  // 1. Unconfigured AI provider -> safe fallback response (200)
  const fallbackRes = await handlers.POST(
    new Request(`http://localhost/api/v1/workspaces/${workspaceId}/extractions`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: 1,
        fileName: "syllabus.pdf",
        mimeType: "application/pdf",
        base64Content: VALID_PDF_BYTES.toString("base64"),
      }),
    }),
    { params: Promise.resolve({ workspaceId }) }
  );
  assert.equal(fallbackRes.status, 200);
  const fallbackBody = await fallbackRes.json();
  assert.equal(fallbackBody.data.extractionStatus, "ai_unavailable_fallback");
  assert.equal(fallbackBody.data.fallbackAvailable, true);
  assert.equal(fallbackBody.data.records.length, 0);

  // 2. Corrupted PDF (bad magic bytes) -> 422 CORRUPTED_DOCUMENT
  const corruptedRes = await handlers.POST(
    new Request(`http://localhost/api/v1/workspaces/${workspaceId}/extractions`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: 1,
        fileName: "corrupted.pdf",
        mimeType: "application/pdf",
        base64Content: Buffer.from("NOT_A_REAL_PDF_HEADER").toString("base64"),
      }),
    }),
    { params: Promise.resolve({ workspaceId }) }
  );
  assert.equal(corruptedRes.status, 422);
  const corruptedBody = await corruptedRes.json();
  assert.equal(corruptedBody.error.details[0].ruleCode, "CORRUPTED_DOCUMENT");

  // 3. Unsupported type -> 415
  const unsupportedRes = await handlers.POST(
    new Request(`http://localhost/api/v1/workspaces/${workspaceId}/extractions`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: 1,
        fileName: "archive.zip",
        mimeType: "application/zip",
        base64Content: Buffer.from("PK\x03\x04").toString("base64"),
      }),
    }),
    { params: Promise.resolve({ workspaceId }) }
  );
  assert.equal(unsupportedRes.status, 415);
  assert.equal((await unsupportedRes.json()).error.code, "UNSUPPORTED_MEDIA_TYPE");

  // 4. Oversized document via FormData -> 413
  const bigFile = new File(
    [Buffer.alloc(SCHEMA_LIMITS.maxDocumentBytes + 16, 0x25)],
    "oversized.pdf",
    { type: "application/pdf" }
  );
  const bigForm = new FormData();
  bigForm.set("expectedVersion", "1");
  bigForm.set("file", bigFile);

  const oversizedRes = await handlers.POST(
    new Request(`http://localhost/api/v1/workspaces/${workspaceId}/extractions`, {
      method: "POST",
      body: bigForm,
    }),
    { params: Promise.resolve({ workspaceId }) }
  );
  assert.equal(oversizedRes.status, 413);
  assert.equal((await oversizedRes.json()).error.code, "FILE_TOO_LARGE");
});
