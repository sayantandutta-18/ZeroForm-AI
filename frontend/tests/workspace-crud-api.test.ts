import assert from "node:assert/strict";
import test from "node:test";
import { LocalDemoPersistenceAdapter, type AccessPrincipal } from "../src/server/adapters/index.ts";
import {
  createWorkspaceItemHandlers,
  createWorkspacesCollectionHandlers,
} from "../src/server/http/index.ts";

const OWNER: AccessPrincipal = {
  isAuthenticated: true,
  isDemoMode: false,
  userId: "33333333-3333-4333-8333-333333333333",
  institutionId: "22222222-2222-4222-8222-222222222222",
  role: "scheduler",
};

const OTHER_USER: AccessPrincipal = {
  isAuthenticated: true,
  isDemoMode: false,
  userId: "99999999-9999-4999-8999-999999999999",
  institutionId: "22222222-2222-4222-8222-222222222222",
  role: "scheduler",
};

const UNAUTHENTICATED: AccessPrincipal = {
  isAuthenticated: false,
  isDemoMode: false,
};

test("CP-33 Workspace CRUD API handles create, list, get, update, conflict, and delete", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const collection = createWorkspacesCollectionHandlers({
    adapter,
    resolvePrincipal: () => OWNER,
  });
  const item = createWorkspaceItemHandlers({
    adapter,
    resolvePrincipal: () => OWNER,
  });

  // POST create with demo seed
  const createRes = await collection.POST(
    new Request("http://localhost/api/v1/workspaces", {
      method: "POST",
      headers: { "content-type": "application/json", "x-request-id": "req-create-1" },
      body: JSON.stringify({
        workflowKind: "course-planner",
        title: "API CRUD CBCS Plan",
        loadDemoSeed: true,
      }),
    })
  );
  assert.equal(createRes.status, 201);
  const createdBody = await createRes.json();
  const workspaceId = createdBody.data.workspace.id as string;
  assert.equal(createdBody.data.workspace.currentVersion, 2);
  assert.equal(createdBody.data.currentVersionSnapshot.inputDataset.payload.courses.length, 5);
  assert.equal(createdBody.meta.requestId, "req-create-1");

  // GET list with workflowKind filter
  const listRes = await collection.GET(
    new Request("http://localhost/api/v1/workspaces?workflowKind=course-planner")
  );
  assert.equal(listRes.status, 200);
  const listBody = await listRes.json();
  assert.equal(listBody.data.workspaces.length, 1);

  // GET single
  const getRes = await item.GET(new Request(`http://localhost/api/v1/workspaces/${workspaceId}`), {
    params: Promise.resolve({ workspaceId }),
  });
  assert.equal(getRes.status, 200);
  const getBody = await getRes.json();
  assert.equal(getBody.data.workspace.title, "API CRUD CBCS Plan");

  // PATCH update
  const patchRes = await item.PATCH(
    new Request(`http://localhost/api/v1/workspaces/${workspaceId}`, {
      method: "PATCH",
      body: JSON.stringify({
        expectedVersion: 2,
        title: "API CRUD CBCS Plan Updated",
      }),
    }),
    { params: Promise.resolve({ workspaceId }) }
  );
  assert.equal(patchRes.status, 200);
  const patchBody = await patchRes.json();
  assert.equal(patchBody.data.workspace.currentVersion, 3);
  assert.equal(patchBody.data.workspace.title, "API CRUD CBCS Plan Updated");

  // PATCH stale expectedVersion -> 409 VERSION_CONFLICT
  const conflictRes = await item.PATCH(
    new Request(`http://localhost/api/v1/workspaces/${workspaceId}`, {
      method: "PATCH",
      body: JSON.stringify({ expectedVersion: 2, title: "Stale" }),
    }),
    { params: Promise.resolve({ workspaceId }) }
  );
  assert.equal(conflictRes.status, 409);
  assert.equal((await conflictRes.json()).error.code, "VERSION_CONFLICT");

  // DELETE draft -> 200, subsequent GET -> 404
  const deleteRes = await item.DELETE(
    new Request(`http://localhost/api/v1/workspaces/${workspaceId}`, { method: "DELETE" }),
    { params: Promise.resolve({ workspaceId }) }
  );
  assert.equal(deleteRes.status, 200);

  const afterDeleteRes = await item.GET(
    new Request(`http://localhost/api/v1/workspaces/${workspaceId}`),
    { params: Promise.resolve({ workspaceId }) }
  );
  assert.equal(afterDeleteRes.status, 404);
});

test("CP-33 Workspace CRUD API rejects invalid payloads and unauthorized/cross-user requests", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  let currentPrincipal: AccessPrincipal = OWNER;

  const collection = createWorkspacesCollectionHandlers({
    adapter,
    resolvePrincipal: () => currentPrincipal,
  });
  const item = createWorkspaceItemHandlers({
    adapter,
    resolvePrincipal: () => currentPrincipal,
  });

  // Unknown field -> 422
  const badCreate = await collection.POST(
    new Request("http://localhost/api/v1/workspaces", {
      method: "POST",
      body: JSON.stringify({
        workflowKind: "exam-seating",
        title: "Valid Title",
        unexpected: true,
      }),
    })
  );
  assert.equal(badCreate.status, 422);

  // Invalid UUID route param -> 422
  const badParam = await item.GET(new Request("http://localhost/api/v1/workspaces/not-a-uuid"), {
    params: Promise.resolve({ workspaceId: "not-a-uuid" }),
  });
  assert.equal(badParam.status, 422);

  // Create as OWNER
  const created = await collection.POST(
    new Request("http://localhost/api/v1/workspaces", {
      method: "POST",
      body: JSON.stringify({ workflowKind: "exam-seating", title: "Private Exam" }),
    })
  );
  const workspaceId = (await created.json()).data.workspace.id as string;

  // Cross-user GET/PATCH/DELETE -> 403 FORBIDDEN
  currentPrincipal = OTHER_USER;
  const crossGet = await item.GET(
    new Request(`http://localhost/api/v1/workspaces/${workspaceId}`),
    {
      params: Promise.resolve({ workspaceId }),
    }
  );
  assert.equal(crossGet.status, 403);
  assert.equal((await crossGet.json()).error.code, "FORBIDDEN");

  const crossDelete = await item.DELETE(
    new Request(`http://localhost/api/v1/workspaces/${workspaceId}`, { method: "DELETE" }),
    { params: Promise.resolve({ workspaceId }) }
  );
  assert.equal(crossDelete.status, 403);

  // Unauthenticated GET/POST -> 401 UNAUTHENTICATED
  currentPrincipal = UNAUTHENTICATED;
  const unauthList = await collection.GET(new Request("http://localhost/api/v1/workspaces"));
  assert.equal(unauthList.status, 401);
  assert.equal((await unauthList.json()).error.code, "UNAUTHENTICATED");

  const unauthGet = await item.GET(
    new Request(`http://localhost/api/v1/workspaces/${workspaceId}`),
    { params: Promise.resolve({ workspaceId }) }
  );
  assert.equal(unauthGet.status, 401);
});
