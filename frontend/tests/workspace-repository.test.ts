import assert from "node:assert/strict";
import test from "node:test";
import {
  AccessControlError,
  EntityNotFoundError,
  LocalDemoPersistenceAdapter,
  PublishedImmutableError,
  VersionConflictError,
  type AccessPrincipal,
} from "../src/server/adapters/index.ts";
import { createWorkspaceRepository } from "../src/server/repositories/index.ts";

const OWNER_PRINCIPAL: AccessPrincipal = {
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

const DEMO_PRINCIPAL: AccessPrincipal = {
  isAuthenticated: false,
  isDemoMode: true,
};

test("CP-28 repository supports create, read, list, update, version snapshot, archive, and delete", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const repo = createWorkspaceRepository(adapter);

  const created = await repo.create(OWNER_PRINCIPAL, {
    workflowKind: "course-planner",
    title: "Spring 2027 CBCS",
    description: "Synthetic test plan",
  });

  assert.equal(created.workspace.currentVersion, 1);
  assert.equal(created.currentVersionSnapshot?.versionNumber, 1);

  const fetched = await repo.getById(OWNER_PRINCIPAL, created.workspace.id);
  assert.equal(fetched.workspace.title, "Spring 2027 CBCS");

  const list = await repo.list(OWNER_PRINCIPAL, { workflowKind: "course-planner" });
  assert.equal(list.length, 1);
  assert.equal(list[0]?.id, created.workspace.id);

  const updated = await repo.update(OWNER_PRINCIPAL, created.workspace.id, 1, {
    title: "Spring 2027 CBCS v2",
    status: "READY_TO_SOLVE",
    changeSummary: "Added constraints",
  });
  assert.equal(updated.workspace.currentVersion, 2);
  assert.equal(updated.currentVersionSnapshot?.lifecycleState, "READY_TO_SOLVE");

  const snapshotted = await repo.createVersionSnapshot(OWNER_PRINCIPAL, created.workspace.id, 2, {
    lifecycleState: "GENERATED",
    changeSummary: "Solver completed",
  });
  assert.equal(snapshotted.workspace.currentVersion, 3);

  const versions = await repo.listVersions(OWNER_PRINCIPAL, created.workspace.id);
  assert.deepEqual(
    versions.map((v) => v.versionNumber),
    [1, 2, 3]
  );

  const v2 = await repo.getVersion(OWNER_PRINCIPAL, created.workspace.id, 2);
  assert.equal(v2.changeSummary, "Added constraints");

  const archived = await repo.archive(OWNER_PRINCIPAL, created.workspace.id, 3);
  assert.equal(archived.status, "ARCHIVED");
  assert.equal((await repo.list(OWNER_PRINCIPAL)).length, 0);
  assert.equal((await repo.list(OWNER_PRINCIPAL, { includeArchived: true })).length, 1);

  const draft = await repo.create(DEMO_PRINCIPAL, {
    workflowKind: "exam-seating",
    title: "Demo Exam Draft",
  });
  await repo.delete(DEMO_PRINCIPAL, draft.workspace.id);
  await assert.rejects(
    () => repo.getById(DEMO_PRINCIPAL, draft.workspace.id),
    (err: unknown) => err instanceof EntityNotFoundError
  );

  const ownerAudits = await repo.listAuditEvents(OWNER_PRINCIPAL, created.workspace.id);
  assert.equal(ownerAudits.length, 4);
});

test("CP-28 repository rejects missing records, stale versions, published deletes, and unauthorized callers", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const repo = createWorkspaceRepository(adapter);

  const missingId = "77777777-7777-4777-8777-777777777777";
  await assert.rejects(
    () => repo.getById(OWNER_PRINCIPAL, missingId),
    (err: unknown) => err instanceof EntityNotFoundError
  );

  const created = await repo.create(OWNER_PRINCIPAL, {
    workflowKind: "teacher-schedule",
    title: "Private Dept Schedule",
  });

  await assert.rejects(
    () => repo.getById(OTHER_USER, created.workspace.id),
    (err: unknown) => err instanceof AccessControlError && err.code === "FORBIDDEN"
  );

  await assert.rejects(
    () =>
      repo.update(OWNER_PRINCIPAL, created.workspace.id, 99, {
        title: "Stale update",
      }),
    (err: unknown) => err instanceof VersionConflictError
  );

  await repo.update(OWNER_PRINCIPAL, created.workspace.id, 1, {
    status: "PUBLISHED",
    publishedVersion: 2,
    changeSummary: "Published plan",
  });

  await assert.rejects(
    () => repo.delete(OWNER_PRINCIPAL, created.workspace.id),
    (err: unknown) => err instanceof PublishedImmutableError
  );

  await assert.rejects(
    () => repo.getVersion(OWNER_PRINCIPAL, created.workspace.id, 999),
    (err: unknown) => err instanceof EntityNotFoundError
  );
});
