import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  createWorkspaceItemHandlers,
  createWorkspaceValidationHandlers,
  createWorkspacesCollectionHandlers,
  resolveRequestPrincipal,
} from "../src/server/http/index.ts";
import { LocalDemoPersistenceAdapter } from "../src/server/adapters/persistence.local.ts";
import {
  AccessControlError,
  assertWorkspaceAccess,
  type AccessPrincipal,
} from "../src/server/adapters/persistence.access.ts";
import type { Workspace } from "../src/types/index.ts";

const INSTITUTION_A = "11111111-1111-4111-8111-111111111111";
const INSTITUTION_B = "22222222-2222-4222-8222-222222222222";
const USER_OWNER = "33333333-3333-4333-8333-333333333333";
const USER_OTHER = "44444444-4444-4444-8444-444444444444";
const WORKSPACE_ID = "55555555-5555-4555-8555-555555555555";

function makeWorkspace(overrides: Partial<Workspace> = {}): Workspace {
  return {
    id: WORKSPACE_ID,
    institutionId: INSTITUTION_A,
    ownerUserId: USER_OWNER,
    workflowKind: "course-planner",
    title: "Test Workspace",
    status: "DRAFT",
    currentVersion: 1,
    publishedVersion: null,
    isDemo: false,
    createdAt: "2026-12-20T10:00:00.000Z",
    updatedAt: "2026-12-20T10:00:00.000Z",
    archivedAt: null,
    ...overrides,
  };
}

function withEnv(
  vars: Readonly<Record<string, string | undefined>>,
  fn: () => Promise<void> | void
): Promise<void> | void {
  const previous = new Map<string, string | undefined>();
  for (const [key, val] of Object.entries(vars)) {
    previous.set(key, process.env[key]);
    if (val === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = val;
    }
  }

  const restore = () => {
    for (const [key, val] of previous.entries()) {
      if (val === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = val;
      }
    }
  };

  try {
    const res = fn();
    if (res instanceof Promise) {
      return res.finally(restore);
    }
    restore();
    return;
  } catch (err) {
    restore();
    throw err;
  }
}

test("CP-72 authentication decision ADR exists and documents demo vs managed auth boundaries", () => {
  const adrPath = path.resolve(
    process.cwd(),
    "..",
    "docs",
    "03-architecture",
    "AUTHENTICATION_DECISION.md"
  );
  assert.equal(fs.existsSync(adrPath), true, "Missing AUTHENTICATION_DECISION.md ADR");
  const content = fs.readFileSync(adrPath, "utf8");
  assert.equal(content.includes("Supabase Auth"), true);
  assert.equal(content.includes("NEXT_PUBLIC_DEMO_MODE"), true);
  assert.equal(content.includes("HttpOnly"), true);
});

test("CP-72 resolveRequestPrincipal ignores spoofed client headers and fails closed in non-demo mode", () => {
  withEnv(
    {
      NEXT_PUBLIC_DEMO_MODE: "false",
      SESSION_SECRET: "zeroform-test-session-secret-0123456789abcdef",
    },
    () => {
      const spoofedRequest = new Request("http://localhost:3000/api/v1/workspaces", {
        headers: {
          "x-user-id": USER_OWNER,
          "x-role": "owner",
          "x-institution-id": INSTITUTION_A,
        },
      });
      const principal = resolveRequestPrincipal(spoofedRequest);
      assert.equal(principal.isAuthenticated, false);
      assert.equal(principal.isDemoMode, false);
      assert.equal(principal.userId, undefined);
      assert.equal(principal.role, undefined);
    }
  );
});

test("CP-72 API routes reject unauthenticated requests with 401 when NEXT_PUBLIC_DEMO_MODE=false", async () => {
  await withEnv(
    {
      NEXT_PUBLIC_DEMO_MODE: "false",
      SESSION_SECRET: "zeroform-test-session-secret-0123456789abcdef",
    },
    async () => {
      const adapter = new LocalDemoPersistenceAdapter();
      const { GET: listWorkspacesGet } = createWorkspacesCollectionHandlers({ adapter });
      const { GET: getWorkspaceByIdGet } = createWorkspaceItemHandlers({ adapter });
      const { POST: validateWorkspacePost } = createWorkspaceValidationHandlers({ adapter });

      const listRes = await listWorkspacesGet(
        new Request("http://localhost:3000/api/v1/workspaces")
      );
      assert.equal(listRes.status, 401);
      const listBody = (await listRes.json()) as { error: { code: string } };
      assert.equal(listBody.error.code, "UNAUTHENTICATED");

      const getRes = await getWorkspaceByIdGet(
        new Request(`http://localhost:3000/api/v1/workspaces/${WORKSPACE_ID}`),
        { params: Promise.resolve({ workspaceId: WORKSPACE_ID }) }
      );
      assert.equal(getRes.status, 401);

      const validateRes = await validateWorkspacePost(
        new Request(`http://localhost:3000/api/v1/workspaces/${WORKSPACE_ID}/validate`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ expectedVersion: 1 }),
        }),
        { params: Promise.resolve({ workspaceId: WORKSPACE_ID }) }
      );
      assert.equal(validateRes.status, 401);
    }
  );
});

test("CP-72 assertWorkspaceAccess isolates demo callers, cross-tenant callers, and non-owners", () => {
  const privateWorkspace = makeWorkspace({ isDemo: false });
  const demoWorkspace = makeWorkspace({ isDemo: true });

  const demoCaller: AccessPrincipal = { isAuthenticated: false, isDemoMode: true };
  // Demo caller can access synthetic demo workspace, but NOT private workspace
  assert.doesNotThrow(() => assertWorkspaceAccess(demoCaller, demoWorkspace, "read"));
  assert.throws(
    () => assertWorkspaceAccess(demoCaller, privateWorkspace, "read"),
    (err: unknown) => err instanceof AccessControlError && err.statusCode === 401
  );

  // Authenticated demo_user cannot read private workspace
  const demoUser: AccessPrincipal = {
    isAuthenticated: true,
    isDemoMode: false,
    userId: USER_OWNER,
    institutionId: INSTITUTION_A,
    role: "demo_user",
  };
  assert.throws(
    () => assertWorkspaceAccess(demoUser, privateWorkspace, "read"),
    (err: unknown) => err instanceof AccessControlError && err.statusCode === 403
  );

  // Cross-institution caller denied
  const crossTenant: AccessPrincipal = {
    isAuthenticated: true,
    isDemoMode: false,
    userId: USER_OWNER,
    institutionId: INSTITUTION_B,
    role: "owner",
  };
  assert.throws(
    () => assertWorkspaceAccess(crossTenant, privateWorkspace, "read"),
    (err: unknown) => err instanceof AccessControlError && err.statusCode === 403
  );

  // Non-owner scheduler denied private workspace read/write, auditor allowed read only
  const otherScheduler: AccessPrincipal = {
    isAuthenticated: true,
    isDemoMode: false,
    userId: USER_OTHER,
    institutionId: INSTITUTION_A,
    role: "scheduler",
  };
  assert.throws(
    () => assertWorkspaceAccess(otherScheduler, privateWorkspace, "read"),
    (err: unknown) => err instanceof AccessControlError && err.statusCode === 403
  );

  const auditor: AccessPrincipal = {
    isAuthenticated: true,
    isDemoMode: false,
    userId: USER_OTHER,
    institutionId: INSTITUTION_A,
    role: "auditor",
  };
  assert.doesNotThrow(() => assertWorkspaceAccess(auditor, privateWorkspace, "read"));
  assert.throws(
    () => assertWorkspaceAccess(auditor, privateWorkspace, "write"),
    (err: unknown) => err instanceof AccessControlError && err.statusCode === 403
  );
});
