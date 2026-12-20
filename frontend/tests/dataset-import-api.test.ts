import assert from "node:assert/strict";
import test from "node:test";
import { SCHEMA_LIMITS } from "../src/schemas/index.ts";
import { LocalDemoPersistenceAdapter, type AccessPrincipal } from "../src/server/adapters/index.ts";
import {
  createWorkspaceImportHandlers,
  createWorkspacesCollectionHandlers,
} from "../src/server/http/index.ts";

const DEMO_PRINCIPAL: AccessPrincipal = {
  isAuthenticated: false,
  isDemoMode: true,
};

async function createCourseWorkspace(adapter: LocalDemoPersistenceAdapter): Promise<string> {
  const workspaces = createWorkspacesCollectionHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const res = await workspaces.POST(
    new Request("http://localhost/api/v1/workspaces", {
      method: "POST",
      body: JSON.stringify({ workflowKind: "course-planner", title: "Import Test CBCS" }),
    })
  );
  const json = await res.json();
  return json.data.workspace.id as string;
}

test("CP-34 accepts valid JSON and multipart CSV uploads and returns row-level errors", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const workspaceId = await createCourseWorkspace(adapter);
  const imports = createWorkspaceImportHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });

  // 1. Valid CSV with quoted field and mixed row errors
  const csvWithRowIssue = [
    "Code,Title,Credits",
    'CS101,"Algorithms, Part I",4',
    "CS102,Bad Credits Row,not-a-number",
  ].join("\n");

  const res = await imports.POST(
    new Request(`http://localhost/api/v1/workspaces/${workspaceId}/imports`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: 1,
        fileName: "courses.csv",
        mimeType: "text/csv",
        content: csvWithRowIssue,
      }),
    }),
    { params: Promise.resolve({ workspaceId }) }
  );

  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.data.workspaceVersion, 2);
  assert.equal(body.data.records.length, 2);
  assert.equal(body.data.records[0].normalizedPayload.title, "Algorithms, Part I");
  assert.equal(body.data.rowErrors.length, 1);
  assert.equal(body.data.rowErrors[0].rowNumber, 3);
  assert.equal(body.data.rowErrors[0].field, "credits");

  // 2. Multipart FormData upload at expectedVersion=2
  const form = new FormData();
  form.set("expectedVersion", "2");
  form.set(
    "file",
    new File(["code,title,credits\nCS201,Databases,3"], "courses-v2.csv", { type: "text/csv" })
  );

  const formRes = await imports.POST(
    new Request(`http://localhost/api/v1/workspaces/${workspaceId}/imports`, {
      method: "POST",
      body: form,
    }),
    { params: Promise.resolve({ workspaceId }) }
  );
  assert.equal(formRes.status, 201);
  const formBody = await formRes.json();
  assert.equal(formBody.data.workspaceVersion, 3);
  assert.equal(formBody.data.rowErrors.length, 0);
});

test("CP-34 rejects malformed CSV, oversized file/row count, and unsupported types", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const workspaceId = await createCourseWorkspace(adapter);
  const imports = createWorkspaceImportHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });

  // Malformed CSV (unterminated quote) -> 422
  const malformedRes = await imports.POST(
    new Request(`http://localhost/api/v1/workspaces/${workspaceId}/imports`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: 1,
        fileName: "broken.csv",
        mimeType: "text/csv",
        content: 'code,title,credits\nCS101,"Unterminated,4',
      }),
    }),
    { params: Promise.resolve({ workspaceId }) }
  );
  assert.equal(malformedRes.status, 422);

  // Unsupported extension / MIME -> 415
  const unsupportedExtRes = await imports.POST(
    new Request(`http://localhost/api/v1/workspaces/${workspaceId}/imports`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: 1,
        fileName: "payload.pdf",
        mimeType: "application/pdf",
        content: "not a csv",
      }),
    }),
    { params: Promise.resolve({ workspaceId }) }
  );
  assert.equal(unsupportedExtRes.status, 415);
  assert.equal((await unsupportedExtRes.json()).error.code, "UNSUPPORTED_MEDIA_TYPE");

  // Binary null byte -> 415
  const binaryRes = await imports.POST(
    new Request(`http://localhost/api/v1/workspaces/${workspaceId}/imports`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: 1,
        fileName: "fake.csv",
        mimeType: "text/csv",
        content: "code,title\nCS101,\u0000bad",
      }),
    }),
    { params: Promise.resolve({ workspaceId }) }
  );
  assert.equal(binaryRes.status, 415);

  // Oversized file -> 413
  const hugeContent = "a".repeat(SCHEMA_LIMITS.maxCsvBytes + 10);
  const oversizedRes = await imports.POST(
    new Request(`http://localhost/api/v1/workspaces/${workspaceId}/imports`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: 1,
        fileName: "huge.csv",
        mimeType: "text/csv",
        content: hugeContent,
      }),
    }),
    { params: Promise.resolve({ workspaceId }) }
  );
  assert.equal(oversizedRes.status, 413);
  assert.equal((await oversizedRes.json()).error.code, "FILE_TOO_LARGE");

  // Excessive row count -> 413
  const manyRows = [
    "code,title,credits",
    ...Array(SCHEMA_LIMITS.maxImportRows + 1).fill("C,T,3"),
  ].join("\n");
  const tooManyRowsRes = await imports.POST(
    new Request(`http://localhost/api/v1/workspaces/${workspaceId}/imports`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: 1,
        fileName: "rows.csv",
        mimeType: "text/csv",
        content: manyRows,
      }),
    }),
    { params: Promise.resolve({ workspaceId }) }
  );
  assert.equal(tooManyRowsRes.status, 413);
});
