import assert from "node:assert/strict";
import test from "node:test";
import { LocalDemoPersistenceAdapter, type AccessPrincipal } from "../src/server/adapters/index.ts";
import {
  createExtractionRecordHandlers,
  createWorkspaceConstraintHandlers,
  createWorkspaceExportHandlers,
  createWorkspaceExtractionHandlers,
  createWorkspaceGenerationHandlers,
  createWorkspaceImportHandlers,
  createWorkspaceItemHandlers,
  createWorkspaceProvenanceHandlers,
  createWorkspaceValidationHandlers,
  createWorkspacesCollectionHandlers,
  resolveRequestPrincipal,
} from "../src/server/http/index.ts";
import {
  DEMO_INSTITUTION_ID,
  createWorkspaceRepository,
} from "../src/server/repositories/index.ts";

const INSTITUTION_A = DEMO_INSTITUTION_ID;
const INSTITUTION_B = "99999999-9999-4999-8999-999999999999";

const OWNER_A: AccessPrincipal = {
  isAuthenticated: true,
  isDemoMode: false,
  userId: "11111111-1111-4111-8111-000000000001",
  institutionId: INSTITUTION_A,
  role: "scheduler",
};

const NON_OWNER_SCHEDULER: AccessPrincipal = {
  isAuthenticated: true,
  isDemoMode: false,
  userId: "11111111-1111-4111-8111-000000000002",
  institutionId: INSTITUTION_A,
  role: "scheduler",
};

const NON_OWNER_AUDITOR: AccessPrincipal = {
  isAuthenticated: true,
  isDemoMode: false,
  userId: "11111111-1111-4111-8111-000000000003",
  institutionId: INSTITUTION_A,
  role: "auditor",
};

const NON_OWNER_VIEWER: AccessPrincipal = {
  isAuthenticated: true,
  isDemoMode: false,
  userId: "11111111-1111-4111-8111-000000000004",
  institutionId: INSTITUTION_A,
  role: "viewer",
};

const OTHER_TENANT_ADMIN: AccessPrincipal = {
  isAuthenticated: true,
  isDemoMode: false,
  userId: OWNER_A.userId,
  institutionId: INSTITUTION_B,
  role: "owner",
};

const UNAUTHENTICATED: AccessPrincipal = {
  isAuthenticated: false,
  isDemoMode: false,
};

const DEMO_UNAUTH: AccessPrincipal = {
  isAuthenticated: false,
  isDemoMode: true,
};

const PDF_B64 = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n", "utf8").toString("base64");

test("CP-73 enforces ownership and role checks across all workspace and data APIs", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const repo = createWorkspaceRepository(adapter);

  // Owner A creates a private workspace with seed, imports CSV, generates, validates
  let principal: AccessPrincipal = OWNER_A;
  const deps = {
    adapter,
    resolvePrincipal: () => principal,
  };

  const collection = createWorkspacesCollectionHandlers(deps);
  const item = createWorkspaceItemHandlers(deps);
  const imports = createWorkspaceImportHandlers(deps);
  const extractions = createWorkspaceExtractionHandlers(deps);
  const extractionRecord = createExtractionRecordHandlers(deps);
  const provenance = createWorkspaceProvenanceHandlers(deps);
  const constraints = createWorkspaceConstraintHandlers(deps);
  const validate = createWorkspaceValidationHandlers(deps);
  const generate = createWorkspaceGenerationHandlers(deps);
  const exportsApi = createWorkspaceExportHandlers(deps);

  const createRes = await collection.POST(
    new Request("http://localhost/api/v1/workspaces", {
      method: "POST",
      body: JSON.stringify({
        workflowKind: "course-planner",
        title: "Owner A Private Schedule",
        loadDemoSeed: true,
      }),
    })
  );
  assert.equal(createRes.status, 201);
  const wsId = (await createRes.json()).data.workspace.id as string;

  // CSV import so there is an extraction record to test PATCH /extractions/[recordId]
  const impRes = await imports.POST(
    new Request(`http://localhost/api/v1/workspaces/${wsId}/imports`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: 2,
        fileName: "private.csv",
        mimeType: "text/csv",
        content: "code,title,credits\nCS101,Intro,4",
      }),
    }),
    { params: Promise.resolve({ workspaceId: wsId }) }
  );
  assert.equal(impRes.status, 201);
  const impBody = await impRes.json();
  const recordId = impBody.data.records[0].id as string;
  let version = impBody.data.workspaceVersion as number;

  // Generate + Validate so export endpoint also holds a valid schedule
  const genRes = await generate.POST(
    new Request(`http://localhost/api/v1/workspaces/${wsId}/generate`, {
      method: "POST",
      body: JSON.stringify({ expectedVersion: version }),
    }),
    { params: Promise.resolve({ workspaceId: wsId }) }
  );
  assert.equal(genRes.status, 200);
  version = (await genRes.json()).data.workspaceVersion as number;

  const valRes = await validate.POST(
    new Request(`http://localhost/api/v1/workspaces/${wsId}/validate`, {
      method: "POST",
      body: JSON.stringify({ expectedVersion: version }),
    }),
    { params: Promise.resolve({ workspaceId: wsId }) }
  );
  assert.equal(valRes.status, 200);
  version = (await valRes.json()).data.workspaceVersion as number;

  const routeCtx = { params: Promise.resolve({ workspaceId: wsId }) };
  const recordCtx = { params: Promise.resolve({ workspaceId: wsId, recordId }) };

  async function exerciseAllEndpoints() {
    return [
      {
        name: "GET item",
        res: await item.GET(new Request(`http://localhost/api/v1/workspaces/${wsId}`), routeCtx),
      },
      {
        name: "PATCH item",
        res: await item.PATCH(
          new Request(`http://localhost/api/v1/workspaces/${wsId}`, {
            method: "PATCH",
            body: JSON.stringify({ expectedVersion: version, title: "Tampered" }),
          }),
          routeCtx
        ),
      },
      {
        name: "DELETE item",
        res: await item.DELETE(
          new Request(`http://localhost/api/v1/workspaces/${wsId}`, { method: "DELETE" }),
          routeCtx
        ),
      },
      {
        name: "POST imports",
        res: await imports.POST(
          new Request(`http://localhost/api/v1/workspaces/${wsId}/imports`, {
            method: "POST",
            body: JSON.stringify({
              expectedVersion: version,
              fileName: "x.csv",
              mimeType: "text/csv",
              content: "code,title,credits\nX,Y,3",
            }),
          }),
          routeCtx
        ),
      },
      {
        name: "POST extractions",
        res: await extractions.POST(
          new Request(`http://localhost/api/v1/workspaces/${wsId}/extractions`, {
            method: "POST",
            body: JSON.stringify({
              expectedVersion: version,
              fileName: "x.pdf",
              mimeType: "application/pdf",
              base64Content: PDF_B64,
            }),
          }),
          routeCtx
        ),
      },
      {
        name: "PATCH extraction record",
        res: await extractionRecord.PATCH(
          new Request(`http://localhost/api/v1/workspaces/${wsId}/extractions/${recordId}`, {
            method: "PATCH",
            body: JSON.stringify({ expectedVersion: version, reviewStatus: "confirmed" }),
          }),
          recordCtx
        ),
      },
      {
        name: "GET provenance",
        res: await provenance.GET(
          new Request(`http://localhost/api/v1/workspaces/${wsId}/provenance`),
          routeCtx
        ),
      },
      {
        name: "POST provenance apply",
        res: await provenance.POST(
          new Request(`http://localhost/api/v1/workspaces/${wsId}/provenance`, {
            method: "POST",
            body: JSON.stringify({
              expectedVersion: version,
              batchId: impBody.data.batch.id,
            }),
          }),
          routeCtx
        ),
      },
      {
        name: "POST interpret",
        res: await constraints.interpretPOST(
          new Request(`http://localhost/api/v1/workspaces/${wsId}/constraints/interpret`, {
            method: "POST",
            body: JSON.stringify({
              expectedVersion: version,
              instruction: "Cap credits at 22.",
            }),
          }),
          routeCtx
        ),
      },
      {
        name: "POST confirm",
        res: await constraints.confirmPOST(
          new Request(`http://localhost/api/v1/workspaces/${wsId}/constraints/confirm`, {
            method: "POST",
            body: JSON.stringify({
              expectedVersion: version,
              constraintId: "11111111-1111-4111-8111-111111111111",
              confirmationStatus: "confirmed",
            }),
          }),
          routeCtx
        ),
      },
      {
        name: "POST validate",
        res: await validate.POST(
          new Request(`http://localhost/api/v1/workspaces/${wsId}/validate`, {
            method: "POST",
            body: JSON.stringify({ expectedVersion: version }),
          }),
          routeCtx
        ),
      },
      {
        name: "POST generate",
        res: await generate.POST(
          new Request(`http://localhost/api/v1/workspaces/${wsId}/generate`, {
            method: "POST",
            body: JSON.stringify({ expectedVersion: version }),
          }),
          routeCtx
        ),
      },
      {
        name: "GET exports",
        res: await exportsApi.GET(
          new Request(
            `http://localhost/api/v1/workspaces/${wsId}/exports?format=csv&expectedVersion=${version}`
          ),
          routeCtx
        ),
      },
      {
        name: "POST exports",
        res: await exportsApi.POST(
          new Request(`http://localhost/api/v1/workspaces/${wsId}/exports`, {
            method: "POST",
            body: JSON.stringify({ expectedVersion: version, format: "csv" }),
          }),
          routeCtx
        ),
      },
    ];
  }

  // 1. Missing identity -> every endpoint returns 401 UNAUTHENTICATED
  principal = UNAUTHENTICATED;
  assert.equal(
    (await collection.GET(new Request("http://localhost/api/v1/workspaces"))).status,
    401
  );
  for (const call of await exerciseAllEndpoints()) {
    assert.equal(call.res.status, 401, `Expected 401 for unauthenticated ${call.name}`);
  }

  // 2. Demo anonymous caller cannot read/modify Owner A's private workspace or audit events (401)
  principal = DEMO_UNAUTH;
  const demoList = await (
    await collection.GET(new Request("http://localhost/api/v1/workspaces"))
  ).json();
  assert.equal(demoList.data.workspaces.length, 0);
  assert.equal((await repo.listAuditEvents(DEMO_UNAUTH)).length, 0);
  for (const call of await exerciseAllEndpoints()) {
    assert.equal(call.res.status, 401, `Expected 401 for demo caller on private ${call.name}`);
  }

  // 3. Non-owner scheduler in same institution -> 403 FORBIDDEN on every endpoint + excluded from list
  principal = NON_OWNER_SCHEDULER;
  const otherList = await (
    await collection.GET(new Request("http://localhost/api/v1/workspaces"))
  ).json();
  assert.equal(otherList.data.workspaces.length, 0);
  for (const call of await exerciseAllEndpoints()) {
    assert.equal(call.res.status, 403, `Expected 403 for non-owner scheduler on ${call.name}`);
  }

  // 4. Read-only viewer cannot create, read, or mutate another user's workspace (403)
  principal = NON_OWNER_VIEWER;
  const viewerCreate = await collection.POST(
    new Request("http://localhost/api/v1/workspaces", {
      method: "POST",
      body: JSON.stringify({ workflowKind: "course-planner", title: "Viewer Attempt" }),
    })
  );
  assert.equal(viewerCreate.status, 403);
  for (const call of await exerciseAllEndpoints()) {
    assert.equal(call.res.status, 403, `Expected 403 for viewer on ${call.name}`);
  }

  // 5. Auditor can read item/provenance/exports (200) but CANNOT create or mutate anything (403)
  principal = NON_OWNER_AUDITOR;
  const auditorCreate = await collection.POST(
    new Request("http://localhost/api/v1/workspaces", {
      method: "POST",
      body: JSON.stringify({ workflowKind: "course-planner", title: "Auditor Attempt" }),
    })
  );
  assert.equal(auditorCreate.status, 403);
  for (const call of await exerciseAllEndpoints()) {
    const expected =
      call.name === "GET item" ||
      call.name === "GET provenance" ||
      call.name === "GET exports" ||
      call.name === "POST exports"
        ? 200
        : 403;
    assert.equal(call.res.status, expected, `Unexpected status for auditor on ${call.name}`);
  }

  // 6. Cross-institution caller -> 404 NOT_FOUND (zero existence leak)
  principal = OTHER_TENANT_ADMIN;
  for (const call of await exerciseAllEndpoints()) {
    assert.equal(call.res.status, 404, `Expected 404 for cross-institution ${call.name}`);
  }

  // 7. Spoofed client identity headers are ignored when NEXT_PUBLIC_DEMO_MODE=false
  const prevDemo = process.env.NEXT_PUBLIC_DEMO_MODE;
  const prevSecret = process.env.SESSION_SECRET;
  process.env.NEXT_PUBLIC_DEMO_MODE = "false";
  if (!process.env.SESSION_SECRET) {
    process.env.SESSION_SECRET = "test-only-session-secret-minimum-32-chars";
  }
  try {
    const spoofed = resolveRequestPrincipal(
      new Request("http://localhost/api/v1/workspaces", {
        headers: {
          "x-user-id": OWNER_A.userId!,
          "x-institution-id": INSTITUTION_A,
          "x-role": "owner",
        },
      })
    );
    assert.equal(spoofed.isAuthenticated, false);
    assert.equal(spoofed.isDemoMode, false);
  } finally {
    if (prevDemo === undefined) delete process.env.NEXT_PUBLIC_DEMO_MODE;
    else process.env.NEXT_PUBLIC_DEMO_MODE = prevDemo;
    if (prevSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSecret;
  }
});
