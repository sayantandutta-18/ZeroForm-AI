import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  AccessControlError,
  assertWorkspaceAccess,
  type AccessPrincipal,
} from "../src/server/adapters/index.ts";

const MIGRATION_0003_PATH = path.resolve(
  process.cwd(),
  "..",
  "database",
  "migrations",
  "0003_rls_and_access_policies.sql"
);

const DATABASE_README_PATH = path.resolve(process.cwd(), "..", "database", "README.md");

const PRIVATE_WORKSPACE = {
  id: "11111111-1111-4111-8111-111111111111",
  institutionId: "22222222-2222-4222-8222-222222222222",
  ownerUserId: "33333333-3333-4333-8333-333333333333",
  isDemo: false,
};

const DEMO_WORKSPACE = {
  ...PRIVATE_WORKSPACE,
  id: "44444444-4444-4444-8444-444444444444",
  isDemo: true,
};

test("CP-27 RLS migration enables and forces row-level security across all domain tables", () => {
  assert.equal(
    fs.existsSync(MIGRATION_0003_PATH),
    true,
    "Missing 0003_rls_and_access_policies.sql"
  );
  const sql = fs.readFileSync(MIGRATION_0003_PATH, "utf8");

  const rlsTables = [
    "institutions",
    "users",
    "memberships",
    "workspaces",
    "workspace_versions",
    "import_batches",
    "extraction_records",
    "input_datasets",
    "constraint_rules",
    "generated_schedules",
    "validation_reports",
    "approval_records",
    "audit_events",
  ];

  for (const table of rlsTables) {
    assert.equal(sql.includes(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;`), true);
    assert.equal(sql.includes(`ALTER TABLE ${table} FORCE ROW LEVEL SECURITY;`), true);
  }

  assert.equal(sql.includes("zeroform_current_user_id()"), true);
  assert.equal(sql.includes("zeroform_can_read_workspace"), true);
  assert.equal(sql.includes("zeroform_can_write_workspace"), true);
  assert.equal(sql.includes("'0003_rls_and_access_policies'"), true);
});

test("CP-27 database README documents that local demo store is not multi-user secure", () => {
  const readme = fs.readFileSync(DATABASE_README_PATH, "utf8");
  assert.equal(readme.includes("not multi-user secure"), true);
  assert.equal(readme.includes("0003_rls_and_access_policies.sql"), true);
});

test("CP-27 access policy enforces owner access, cross-user denial, and unauthenticated denial", () => {
  const owner: AccessPrincipal = {
    isAuthenticated: true,
    isDemoMode: false,
    userId: PRIVATE_WORKSPACE.ownerUserId,
    institutionId: PRIVATE_WORKSPACE.institutionId,
    role: "scheduler",
  };
  const otherUserSameInstitution: AccessPrincipal = {
    isAuthenticated: true,
    isDemoMode: false,
    userId: "99999999-9999-4999-8999-999999999999",
    institutionId: PRIVATE_WORKSPACE.institutionId,
    role: "scheduler",
  };
  const otherInstitutionUser: AccessPrincipal = {
    isAuthenticated: true,
    isDemoMode: false,
    userId: PRIVATE_WORKSPACE.ownerUserId,
    institutionId: "88888888-8888-4888-8888-888888888888",
    role: "owner",
  };
  const unauthenticated: AccessPrincipal = {
    isAuthenticated: false,
    isDemoMode: false,
  };
  const demoPrincipal: AccessPrincipal = {
    isAuthenticated: false,
    isDemoMode: true,
  };

  // Owner succeeds
  assert.doesNotThrow(() => assertWorkspaceAccess(owner, PRIVATE_WORKSPACE, "read"));
  assert.doesNotThrow(() => assertWorkspaceAccess(owner, PRIVATE_WORKSPACE, "write"));
  assert.doesNotThrow(() => assertWorkspaceAccess(owner, PRIVATE_WORKSPACE, "delete"));

  // Cross-user denied (403)
  assert.throws(
    () => assertWorkspaceAccess(otherUserSameInstitution, PRIVATE_WORKSPACE, "read"),
    (err: unknown) => err instanceof AccessControlError && err.code === "FORBIDDEN"
  );
  assert.throws(
    () => assertWorkspaceAccess(otherUserSameInstitution, PRIVATE_WORKSPACE, "write"),
    (err: unknown) => err instanceof AccessControlError && err.code === "FORBIDDEN"
  );

  // Cross-institution denied (403)
  assert.throws(
    () => assertWorkspaceAccess(otherInstitutionUser, PRIVATE_WORKSPACE, "read"),
    (err: unknown) => err instanceof AccessControlError && err.code === "FORBIDDEN"
  );

  // Unauthenticated denied (401)
  assert.throws(
    () => assertWorkspaceAccess(unauthenticated, PRIVATE_WORKSPACE, "read"),
    (err: unknown) => err instanceof AccessControlError && err.code === "UNAUTHENTICATED"
  );

  // Demo mode can read synthetic demo workspace but cannot touch private workspace
  assert.doesNotThrow(() => assertWorkspaceAccess(demoPrincipal, DEMO_WORKSPACE, "read"));
  assert.throws(
    () => assertWorkspaceAccess(demoPrincipal, PRIVATE_WORKSPACE, "read"),
    (err: unknown) => err instanceof AccessControlError && err.code === "UNAUTHENTICATED"
  );
});
