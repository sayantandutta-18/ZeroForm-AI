import assert from "node:assert/strict";
import test from "node:test";
import { LocalDemoPersistenceAdapter, type AccessPrincipal } from "../src/server/adapters/index.ts";
import {
  createExtractionRecordHandlers,
  createWorkspaceExtractionHandlers,
  createWorkspaceImportHandlers,
  createWorkspaceProvenanceHandlers,
  createWorkspacesCollectionHandlers,
} from "../src/server/http/index.ts";
import { createWorkspaceRepository } from "../src/server/repositories/index.ts";
import { createServerServices, type DocumentExtractorPort } from "../src/server/services/index.ts";

const DEMO_PRINCIPAL: AccessPrincipal = {
  isAuthenticated: false,
  isDemoMode: true,
};

const VALID_PDF_BYTES = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n", "utf8");

test("CP-50 tracks CSV & document provenance, preserves raw values across multi-step edits, and blocks unreviewed imports", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const repo = createWorkspaceRepository(adapter);

  const workspaces = createWorkspacesCollectionHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const createRes = await workspaces.POST(
    new Request("http://localhost/api/v1/workspaces", {
      method: "POST",
      body: JSON.stringify({
        workflowKind: "course-planner",
        title: "CP-50 Provenance Test",
        loadDemoSeed: true,
      }),
    })
  );
  const ws = (await createRes.json()).data.workspace as { id: string; currentVersion: number };

  // 1. Import CSV -> records stay NEEDS_REVIEW and do NOT alter inputDataset until reviewed & applied
  const imports = createWorkspaceImportHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const csvRes = await imports.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/imports`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: ws.currentVersion,
        fileName: "spring-courses.csv",
        mimeType: "text/csv",
        content: [
          "Code,Title,Credits,Expected Enrollment",
          "CS410,Cloud Architecture,3,45",
          "CS499,Bad Row Drop Me,4,20",
        ].join("\n"),
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(csvRes.status, 201);
  const csvBody = await csvRes.json();
  const csvBatchId = csvBody.data.batch.id as string;
  const csvRow1Id = csvBody.data.records[0].id as string;
  const csvRow2Id = csvBody.data.records[1].id as string;
  let version = csvBody.data.workspaceVersion as number;

  // Verify inputDataset was NOT modified by raw CSV upload (still 5 demo courses, no CS410 yet)
  const preReviewState = await repo.getById(DEMO_PRINCIPAL, ws.id);
  const preCourses =
    preReviewState.currentVersionSnapshot?.inputDataset?.payload.workflowKind === "course-planner"
      ? preReviewState.currentVersionSnapshot.inputDataset.payload.courses
      : [];
  assert.equal(
    preCourses.some((c) => c.code === "CS410"),
    false
  );

  // 2. Extract PDF document via mock extractor -> captures fileName, pageNumber, confidence
  const mockExtractor: DocumentExtractorPort = {
    providerName: "mock-doc",
    async extractDocument() {
      return {
        records: [
          {
            recordType: "course-planner",
            pageNumber: 3,
            rawPayload: { Code: "CS50?", Title: "AI Seminar Scan", Credits: "2?" },
            normalizedPayload: { code: "CS500", title: "AI Seminar Scan", credits: 2 },
            confidence: 0.58,
          },
        ],
      };
    },
  };
  const extractions = createWorkspaceExtractionHandlers({
    getServices: () => createServerServices({ adapter, documentExtractor: mockExtractor }),
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const form = new FormData();
  form.set("expectedVersion", String(version));
  form.set("file", new File([VALID_PDF_BYTES], "handbook-p3.pdf", { type: "application/pdf" }));
  const exRes = await extractions.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/extractions`, {
      method: "POST",
      body: form,
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(exRes.status, 201);
  const exBody = await exRes.json();
  const pdfRecordId = exBody.data.records[0].id as string;
  version = exBody.data.workspaceVersion;

  // 3. GET /provenance lists both batches and all 3 records with exact sourceRef & confidence
  const provenanceHandlers = createWorkspaceProvenanceHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const provRes = await provenanceHandlers.GET(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/provenance`),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(provRes.status, 200);
  const provBody = await provRes.json();
  assert.equal(provBody.data.batches.length, 2);
  assert.equal(provBody.data.records.length, 3);
  assert.equal(provBody.data.summary.pendingCount, 3);

  const csvTracked = provBody.data.records.find((r: { id: string }) => r.id === csvRow1Id);
  assert.equal(csvTracked.sourceRef.fileName, "spring-courses.csv");
  assert.equal(csvTracked.sourceRef.rowNumber, 2);
  assert.equal(csvTracked.confidence, 1);

  const pdfTracked = provBody.data.records.find((r: { id: string }) => r.id === pdfRecordId);
  assert.equal(pdfTracked.sourceRef.fileName, "handbook-p3.pdf");
  assert.equal(pdfTracked.sourceRef.pageNumber, 3);
  assert.equal(pdfTracked.confidence, 0.58);

  // 4. Attempting to apply unreviewed CSV batch fails (422) until all rows reviewed
  const blockedApplyRes = await provenanceHandlers.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/provenance`, {
      method: "POST",
      body: JSON.stringify({ expectedVersion: version, batchId: csvBatchId }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(blockedApplyRes.status, 422);

  // 5. Correct CSV Row 1 twice, confirm provenance & rawPayload stay linked and correctionHistory appends cleanly
  const recordHandlers = createExtractionRecordHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });

  const edit1Res = await recordHandlers.PATCH(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/extractions/${csvRow1Id}`, {
      method: "PATCH",
      body: JSON.stringify({
        expectedVersion: version,
        reviewStatus: "corrected",
        normalizedPayload: {
          code: "CS410",
          title: "Cloud Architecture & Systems",
          credits: 4,
          expectedEnrollment: 55,
        },
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id, recordId: csvRow1Id }) }
  );
  assert.equal(edit1Res.status, 200);
  const edit1Body = await edit1Res.json();
  version = edit1Body.data.workspaceVersion;
  assert.equal(edit1Body.data.record.rawPayload.Credits, "3");
  assert.equal(edit1Body.data.record.normalizedPayload.credits, 4);
  assert.equal(edit1Body.data.record.correctionHistory.length, 1);

  const edit2Res = await recordHandlers.PATCH(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/extractions/${csvRow1Id}`, {
      method: "PATCH",
      body: JSON.stringify({
        expectedVersion: version,
        reviewStatus: "corrected",
        normalizedPayload: {
          code: "CS410",
          title: "Cloud Architecture & Distributed Systems",
          credits: 4,
          expectedEnrollment: 60,
        },
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id, recordId: csvRow1Id }) }
  );
  assert.equal(edit2Res.status, 200);
  const edit2Body = await edit2Res.json();
  version = edit2Body.data.workspaceVersion;
  assert.equal(edit2Body.data.record.correctionHistory.length, 2);
  assert.equal(edit2Body.data.record.sourceRef.fileName, "spring-courses.csv");
  assert.equal(edit2Body.data.record.sourceRef.rowNumber, 2);
  assert.equal(edit2Body.data.record.rawPayload.Title, "Cloud Architecture");

  // Reject CSV Row 2 so it never affects the dataset
  const rejectRes = await recordHandlers.PATCH(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/extractions/${csvRow2Id}`, {
      method: "PATCH",
      body: JSON.stringify({
        expectedVersion: version,
        reviewStatus: "rejected",
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id, recordId: csvRow2Id }) }
  );
  assert.equal(rejectRes.status, 200);
  version = (await rejectRes.json()).data.workspaceVersion;

  // 6. Now apply reviewed CSV batch -> CS410 (corrected) enters inputDataset, CS499 (rejected) excluded, sourceBatchIds linked
  const applyRes = await provenanceHandlers.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/provenance`, {
      method: "POST",
      body: JSON.stringify({ expectedVersion: version, batchId: csvBatchId }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(applyRes.status, 200);
  const applyBody = await applyRes.json();
  assert.equal(applyBody.data.appliedCount, 1);
  assert.equal(applyBody.data.rejectedCount, 1);
  assert.equal(applyBody.data.inputDataset.sourceBatchIds.includes(csvBatchId), true);

  const appliedCourses = applyBody.data.inputDataset.payload.courses as {
    code: string;
    title: string;
    credits: number;
  }[];
  const cs410 = appliedCourses.find((c) => c.code === "CS410");
  assert.equal(cs410?.title, "Cloud Architecture & Distributed Systems");
  assert.equal(cs410?.credits, 4);
  assert.equal(
    appliedCourses.some((c) => c.code === "CS499"),
    false
  );

  // Verify audit trail recorded import.uploaded and import.corrected events
  const audits = await repo.listAuditEvents(DEMO_PRINCIPAL, ws.id);
  assert.equal(
    audits.some((e) => e.action === "import.uploaded"),
    true
  );
  assert.equal(audits.filter((e) => e.action === "import.corrected").length, 3);
});
