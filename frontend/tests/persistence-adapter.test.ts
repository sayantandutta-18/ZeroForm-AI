import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  EntityNotFoundError,
  LocalDemoPersistenceAdapter,
  PersistenceUnavailableError,
  PublishedImmutableError,
  SupabasePersistenceAdapter,
  VersionConflictError,
  createPersistenceAdapter,
  type PersistenceAdapter,
  type RepositoryContext,
} from "../src/server/adapters/index.ts";
import type { AuditEvent, WorkspaceVersion } from "../src/types/index.ts";

const CTX_A: RepositoryContext = {
  institutionId: "11111111-1111-4111-8111-111111111111",
  actorId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
};

const CTX_OTHER: RepositoryContext = {
  institutionId: "22222222-2222-4222-8222-222222222222",
  actorId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
};

async function runPersistenceContractSuite(
  createAdapter: () => Promise<{ adapter: PersistenceAdapter; cleanup: () => Promise<void> }>
): Promise<void> {
  const { adapter, cleanup } = await createAdapter();
  try {
    const health = await adapter.healthCheck();
    assert.equal(health.provider, "local");
    assert.equal(health.ready, true);

    const created = await adapter.createWorkspace(CTX_A, {
      workflowKind: "course-planner",
      title: "Fall 2026 CBCS Plan",
      description: "Synthetic contract check",
    });
    assert.equal(created.currentVersion, 1);
    assert.equal(created.status, "DRAFT");

    // Mutation of returned object must not affect stored state
    created.title = "Mutated In Caller";
    const fetched = await adapter.getWorkspace(CTX_A, created.id);
    assert.ok(fetched);
    assert.equal(fetched.title, "Fall 2026 CBCS Plan");

    // Tenant isolation check
    assert.equal(await adapter.getWorkspace(CTX_OTHER, created.id), null);
    assert.equal((await adapter.listWorkspaces(CTX_OTHER)).length, 0);

    // Optimistic version check
    const updated = await adapter.updateWorkspace(CTX_A, created.id, 1, {
      title: "Fall 2026 Updated",
      status: "READY_TO_SOLVE",
    });
    assert.equal(updated.currentVersion, 2);

    await assert.rejects(
      () => adapter.updateWorkspace(CTX_A, created.id, 1, { title: "Stale Write" }),
      (err: unknown) => err instanceof VersionConflictError
    );

    // Version snapshot & duplicate rejection
    const versionSnapshot: WorkspaceVersion = {
      id: "33333333-3333-4333-8333-333333333333",
      workspaceId: created.id,
      versionNumber: 2,
      lifecycleState: "READY_TO_SOLVE",
      inputDataset: null,
      constraints: [],
      schedule: null,
      validationReport: null,
      changeSummary: "Ready for solver",
      createdBy: CTX_A.actorId,
      createdAt: "2026-12-20T07:00:00.000Z",
    };
    await adapter.appendVersion(CTX_A, versionSnapshot);
    const versions = await adapter.listVersions(CTX_A, created.id);
    assert.equal(versions.length, 1);
    assert.equal((await adapter.getVersion(CTX_A, created.id, 2))?.versionNumber, 2);

    await assert.rejects(
      () => adapter.appendVersion(CTX_A, versionSnapshot),
      (err: unknown) => err instanceof VersionConflictError
    );

    // Audit events
    const auditEvent: AuditEvent = {
      id: "44444444-4444-4444-8444-444444444444",
      institutionId: CTX_A.institutionId,
      workspaceId: created.id,
      actorId: CTX_A.actorId,
      action: "workspace.created",
      resourceType: "workspace",
      resourceId: created.id,
      metadata: { source: "contract-test" },
      requestId: "req-cp24",
      createdAt: "2026-12-20T07:00:00.000Z",
    };
    await adapter.appendAuditEvent(auditEvent);
    assert.equal((await adapter.listAuditEvents(CTX_A, created.id)).length, 1);
    assert.equal((await adapter.listAuditEvents(CTX_OTHER, created.id)).length, 0);

    // Published workspace cannot be deleted
    const published = await adapter.updateWorkspace(CTX_A, created.id, 2, {
      status: "PUBLISHED",
      publishedVersion: 2,
    });
    assert.equal(published.status, "PUBLISHED");

    await assert.rejects(
      () => adapter.deleteWorkspace(CTX_A, created.id),
      (err: unknown) => err instanceof PublishedImmutableError
    );

    // Draft workspace deletes cleanly; missing workspace throws EntityNotFoundError
    const draft = await adapter.createWorkspace(CTX_A, {
      workflowKind: "exam-seating",
      title: "Draft Exam Room",
    });
    await adapter.deleteWorkspace(CTX_A, draft.id);
    assert.equal(await adapter.getWorkspace(CTX_A, draft.id), null);

    await assert.rejects(
      () => adapter.deleteWorkspace(CTX_A, draft.id),
      (err: unknown) => err instanceof EntityNotFoundError
    );
  } finally {
    await cleanup();
  }
}

test("CP-24 repository contract passes on in-memory LocalDemoPersistenceAdapter", async () => {
  await runPersistenceContractSuite(async () => {
    const adapter = new LocalDemoPersistenceAdapter();
    return { adapter, cleanup: () => adapter.reset() };
  });
});

test("CP-24 repository contract passes and reloads on file-backed LocalDemoPersistenceAdapter", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "zeroform-cp24-"));
  const filePath = path.join(tempDir, "local-store.json");

  await runPersistenceContractSuite(async () => {
    const adapter = new LocalDemoPersistenceAdapter({ storageFilePath: filePath });
    return {
      adapter,
      cleanup: async () => {
        await adapter.reset();
        fs.rmSync(tempDir, { recursive: true, force: true });
      },
    };
  });

  // Verify persistence across separate adapter instances
  const writer = new LocalDemoPersistenceAdapter({ storageFilePath: filePath });
  const saved = await writer.createWorkspace(CTX_A, {
    workflowKind: "teacher-schedule",
    title: "Persisted Schedule",
  });

  const reader = new LocalDemoPersistenceAdapter({ storageFilePath: filePath });
  const reloaded = await reader.getWorkspace(CTX_A, saved.id);
  assert.ok(reloaded);
  assert.equal(reloaded.title, "Persisted Schedule");

  await writer.reset();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

test("CP-24 persistence factory selects local by default and isolates supabase secrets", async () => {
  const local = createPersistenceAdapter({
    env: { persistenceProvider: "local" },
  });
  assert.equal(local.provider, "local");

  const secretUrl = "postgresql://user:super-secret-password@db.example.invalid:5432/postgres";
  const secretKey = "service-role-secret-value-never-leak";
  const supabase = createPersistenceAdapter({
    env: {
      persistenceProvider: "supabase",
      databaseUrl: secretUrl,
      supabaseUrl: "https://demo.supabase.co",
      supabaseServiceRoleKey: secretKey,
    },
  });

  assert.equal(supabase instanceof SupabasePersistenceAdapter, true);
  const health = await supabase.healthCheck();
  assert.equal(health.provider, "supabase");
  assert.equal(health.ready, false);
  assert.equal(JSON.stringify(health).includes(secretUrl), false);
  assert.equal(JSON.stringify(health).includes(secretKey), false);

  await assert.rejects(
    () => supabase.listWorkspaces(CTX_A),
    (err: unknown) => {
      assert.ok(err instanceof PersistenceUnavailableError);
      assert.equal(err.message.includes(secretUrl), false);
      assert.equal(err.message.includes(secretKey), false);
      return true;
    }
  );
});
