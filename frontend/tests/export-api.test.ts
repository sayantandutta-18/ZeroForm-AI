import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { LocalDemoPersistenceAdapter, type AccessPrincipal } from "../src/server/adapters/index.ts";
import {
  createWorkspaceExportHandlers,
  createWorkspaceGenerationHandlers,
  createWorkspaceItemHandlers,
  createWorkspaceValidationHandlers,
  createWorkspacesCollectionHandlers,
} from "../src/server/http/index.ts";
import { DEMO_INSTITUTION_ID } from "../src/server/repositories/index.ts";
import { getWorkflowSeedPreset } from "../src/server/seeds/index.ts";
import type { WorkflowKind } from "../src/types/index.ts";

const DEMO_PRINCIPAL: AccessPrincipal = {
  isAuthenticated: false,
  isDemoMode: true,
};

async function createAndGenerateValidWorkspace(
  adapter: LocalDemoPersistenceAdapter,
  workflowKind: WorkflowKind,
  seedVariant: "standard" | "conflict" = "standard"
) {
  const workspaces = createWorkspacesCollectionHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const createRes = await workspaces.POST(
    new Request("http://localhost/api/v1/workspaces", {
      method: "POST",
      body: JSON.stringify({
        workflowKind,
        title: `Export API ${workflowKind} (${seedVariant})`,
        loadDemoSeed: seedVariant === "standard",
      }),
    })
  );
  assert.equal(createRes.status, 201);
  let ws = (await createRes.json()).data.workspace as {
    id: string;
    currentVersion: number;
    workflowKind: WorkflowKind;
  };

  if (seedVariant === "conflict") {
    const conflictSeed = getWorkflowSeedPreset(workflowKind, "conflict");
    const items = createWorkspaceItemHandlers({
      adapter,
      resolvePrincipal: () => DEMO_PRINCIPAL,
    });
    const patchRes = await items.PATCH(
      new Request(`http://localhost/api/v1/workspaces/${ws.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          expectedVersion: ws.currentVersion,
          inputPayload: conflictSeed.inputPayload,
          constraints: conflictSeed.constraints,
        }),
      }),
      { params: Promise.resolve({ workspaceId: ws.id }) }
    );
    assert.equal(patchRes.status, 200);
    ws = (await patchRes.json()).data.workspace;
  }

  const generator = createWorkspaceGenerationHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const genRes = await generator.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/generate`, {
      method: "POST",
      body: JSON.stringify({ expectedVersion: ws.currentVersion }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(genRes.status, 200);
  const genBody = await genRes.json();

  const validator = createWorkspaceValidationHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const valRes = await validator.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/validate`, {
      method: "POST",
      body: JSON.stringify({ expectedVersion: genBody.data.workspaceVersion }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(valRes.status, 200);
  const valBody = await valRes.json();

  return {
    workspaceId: ws.id,
    version: valBody.data.workspaceVersion as number,
    isValid: valBody.data.report.isValid as boolean,
  };
}

test("CP-39 exports deterministic workflow-specific CSV, print HTML, and ICS across all 4 workflows", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const exportHandlers = createWorkspaceExportHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });

  const expectedHeaders: Record<WorkflowKind, string> = {
    "course-planner":
      "version,assignmentId,courseCode,courseTitle,credits,departmentCode,section,roomCode,roomName,day,startTime,endTime,slotLabel,enrolledCount,isLocked",
    "exam-seating":
      "version,assignmentId,sessionCode,examDate,candidateNumber,candidateName,cohort,courseCode,roomCode,seatLabel,row,column,requiresAccessibleSeat,isLocked",
    "student-arrangement":
      "version,teamId,teamLabel,studentNumber,displayName,cohort,departmentCode,verifiedSkills,coveredSkills,missingSkills,isLocked",
    "teacher-schedule":
      "version,assignmentId,facultyCode,facultyName,courseCode,classGroup,roomCode,day,startTime,endTime,slotLabel,isLocked",
  };

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "zeroform-cp39-"));
  try {
    for (const kind of [
      "course-planner",
      "exam-seating",
      "student-arrangement",
      "teacher-schedule",
    ] as const) {
      const ws = await createAndGenerateValidWorkspace(adapter, kind, "standard");
      assert.equal(ws.isValid, true);

      // 1. Deterministic CSV export (verify repeated calls match byte-for-byte)
      const csvRes1 = await exportHandlers.POST(
        new Request(`http://localhost/api/v1/workspaces/${ws.workspaceId}/exports`, {
          method: "POST",
          body: JSON.stringify({ expectedVersion: ws.version, format: "csv" }),
        }),
        { params: Promise.resolve({ workspaceId: ws.workspaceId }) }
      );
      assert.equal(csvRes1.status, 200);
      const csvBody1 = (await csvRes1.json()).data;

      const csvRes2 = await exportHandlers.POST(
        new Request(`http://localhost/api/v1/workspaces/${ws.workspaceId}/exports`, {
          method: "POST",
          body: JSON.stringify({ expectedVersion: ws.version, format: "csv" }),
        }),
        { params: Promise.resolve({ workspaceId: ws.workspaceId }) }
      );
      const csvBody2 = (await csvRes2.json()).data;
      assert.equal(csvBody1.content, csvBody2.content);
      assert.equal(csvBody1.checksumSha256, csvBody2.checksumSha256);
      assert.equal(csvBody1.fileName, `${kind}-v${ws.version}.csv`);

      const csvLines = (csvBody1.content as string).split("\n");
      assert.equal(csvLines[0], expectedHeaders[kind]);
      assert.equal(csvLines.length, csvBody1.rowCount + 1);
      assert.equal(csvLines[1]?.startsWith(`${ws.version},`), true);

      // Persist & re-open CSV file to verify disk output
      const csvPath = path.join(tempDir, csvBody1.fileName);
      fs.writeFileSync(csvPath, csvBody1.content, "utf8");
      const diskCsv = fs.readFileSync(csvPath, "utf8");
      assert.equal(diskCsv.split("\n")[0], expectedHeaders[kind]);

      // 2. Print HTML download via GET ?download=1
      const printRes = await exportHandlers.GET(
        new Request(
          `http://localhost/api/v1/workspaces/${ws.workspaceId}/exports?format=print&expectedVersion=${ws.version}&download=1`
        ),
        { params: Promise.resolve({ workspaceId: ws.workspaceId }) }
      );
      assert.equal(printRes.status, 200);
      assert.equal(printRes.headers.get("content-type")?.includes("text/html"), true);
      assert.equal(
        printRes.headers.get("content-disposition")?.includes(`${kind}-v${ws.version}.html`),
        true
      );
      assert.equal(printRes.headers.get("x-content-type-options"), "nosniff");
      const printHtml = await printRes.text();
      assert.equal(printHtml.includes("@media print"), true);
      assert.equal(printHtml.includes(`v${ws.version}`), true);
      assert.equal(printHtml.includes("<table>"), true);

      // 3. ICS download via GET ?download=true
      const icsRes = await exportHandlers.GET(
        new Request(
          `http://localhost/api/v1/workspaces/${ws.workspaceId}/exports?format=ics&expectedVersion=${ws.version}&download=true`
        ),
        { params: Promise.resolve({ workspaceId: ws.workspaceId }) }
      );
      assert.equal(icsRes.status, 200);
      assert.equal(icsRes.headers.get("content-type")?.includes("text/calendar"), true);
      const icsText = await icsRes.text();
      assert.equal(icsText.includes("BEGIN:VCALENDAR"), true);
      assert.equal(icsText.includes(`X-ZEROFORM-VERSION:${ws.version}`), true);
      assert.equal(icsText.includes("BEGIN:VEVENT"), true);
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("CP-39 neutralizes CSV formula injection and escapes XSS in print HTML exports", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const workspaces = createWorkspacesCollectionHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const createRes = await workspaces.POST(
    new Request("http://localhost/api/v1/workspaces", {
      method: "POST",
      body: JSON.stringify({
        workflowKind: "course-planner",
        title: '<script>alert("xss")</script> Plan',
        loadDemoSeed: true,
      }),
    })
  );
  const ws = (await createRes.json()).data.workspace as { id: string; currentVersion: number };
  const seed = getWorkflowSeedPreset("course-planner", "standard");
  const injectedCourse = {
    ...seed.inputPayload.courses[0]!,
    title: "=CMD('calc')",
    departmentCode: "+DANGEROUS",
  };
  const items = createWorkspaceItemHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const patchRes = await items.PATCH(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        expectedVersion: ws.currentVersion,
        inputPayload: {
          ...seed.inputPayload,
          courses: [injectedCourse, ...seed.inputPayload.courses.slice(1)],
        },
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  const patchedVersion = (await patchRes.json()).data.workspace.currentVersion as number;

  const generator = createWorkspaceGenerationHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const genRes = await generator.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/generate`, {
      method: "POST",
      body: JSON.stringify({ expectedVersion: patchedVersion }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  const genVersion = (await genRes.json()).data.workspaceVersion as number;

  const exportHandlers = createWorkspaceExportHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const csvRes = await exportHandlers.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/exports`, {
      method: "POST",
      body: JSON.stringify({ expectedVersion: genVersion, format: "csv" }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  const csvContent = (await csvRes.json()).data.content as string;
  assert.equal(csvContent.includes("'=CMD('calc')"), true);
  assert.equal(csvContent.includes("'+DANGEROUS"), true);

  const printRes = await exportHandlers.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/exports`, {
      method: "POST",
      body: JSON.stringify({ expectedVersion: genVersion, format: "print" }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  const htmlContent = (await printRes.json()).data.content as string;
  assert.equal(htmlContent.includes("<script>"), false);
  assert.equal(htmlContent.includes("&lt;script&gt;"), true);
});

test("CP-39 rejects unvalidated/infeasible exports (422), missing schedules (422), stale versions (409), and unauthorized callers", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const exportHandlers = createWorkspaceExportHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });

  // 1. No schedule -> 422
  const workspaces = createWorkspacesCollectionHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const emptyRes = await workspaces.POST(
    new Request("http://localhost/api/v1/workspaces", {
      method: "POST",
      body: JSON.stringify({ workflowKind: "course-planner", title: "Empty Plan" }),
    })
  );
  const emptyWs = (await emptyRes.json()).data.workspace as { id: string; currentVersion: number };
  const missingSchedExport = await exportHandlers.POST(
    new Request(`http://localhost/api/v1/workspaces/${emptyWs.id}/exports`, {
      method: "POST",
      body: JSON.stringify({ expectedVersion: emptyWs.currentVersion, format: "csv" }),
    }),
    { params: Promise.resolve({ workspaceId: emptyWs.id }) }
  );
  assert.equal(missingSchedExport.status, 422);
  assert.equal((await missingSchedExport.json()).error.code, "VALIDATION_FAILED");

  // 2. Hard constraint violations -> 422 CONSTRAINT_VIOLATION
  const conflictWs = await createAndGenerateValidWorkspace(adapter, "course-planner", "conflict");
  assert.equal(conflictWs.isValid, false);
  const blockedExport = await exportHandlers.POST(
    new Request(`http://localhost/api/v1/workspaces/${conflictWs.workspaceId}/exports`, {
      method: "POST",
      body: JSON.stringify({ expectedVersion: conflictWs.version, format: "csv" }),
    }),
    { params: Promise.resolve({ workspaceId: conflictWs.workspaceId }) }
  );
  assert.equal(blockedExport.status, 422);
  assert.equal((await blockedExport.json()).error.code, "CONSTRAINT_VIOLATION");

  // 3. Stale expectedVersion -> 409 VERSION_CONFLICT
  const staleRes = await exportHandlers.POST(
    new Request(`http://localhost/api/v1/workspaces/${conflictWs.workspaceId}/exports`, {
      method: "POST",
      body: JSON.stringify({ expectedVersion: 999, format: "csv" }),
    }),
    { params: Promise.resolve({ workspaceId: conflictWs.workspaceId }) }
  );
  assert.equal(staleRes.status, 409);
  assert.equal((await staleRes.json()).error.code, "VERSION_CONFLICT");

  // 4. Auth & permission guards
  const unauthHandlers = createWorkspaceExportHandlers({
    adapter,
    resolvePrincipal: () => ({ isAuthenticated: false, isDemoMode: false }),
  });
  const unauthRes = await unauthHandlers.POST(
    new Request(`http://localhost/api/v1/workspaces/${emptyWs.id}/exports`, {
      method: "POST",
      body: JSON.stringify({ expectedVersion: emptyWs.currentVersion, format: "csv" }),
    }),
    { params: Promise.resolve({ workspaceId: emptyWs.id }) }
  );
  assert.equal(unauthRes.status, 401);

  const viewerHandlers = createWorkspaceExportHandlers({
    adapter,
    resolvePrincipal: () => ({
      isAuthenticated: true,
      isDemoMode: false,
      userId: "88888888-8888-4888-8888-888888888888",
      institutionId: DEMO_INSTITUTION_ID,
      role: "viewer",
    }),
  });
  const viewerRes = await viewerHandlers.POST(
    new Request(`http://localhost/api/v1/workspaces/${emptyWs.id}/exports`, {
      method: "POST",
      body: JSON.stringify({ expectedVersion: emptyWs.currentVersion, format: "csv" }),
    }),
    { params: Promise.resolve({ workspaceId: emptyWs.id }) }
  );
  assert.equal(viewerRes.status, 403);
});
