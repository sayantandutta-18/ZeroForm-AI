import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { PLAN_LIFECYCLE_STATES, WORKFLOW_KINDS } from "../src/types/index.ts";

const MIGRATION_0002_PATH = path.resolve(
  process.cwd(),
  "..",
  "database",
  "migrations",
  "0002_indexes_and_constraints.sql"
);

test("CP-26 migration defines indexes for owner, workflow kind, updated_at, and FK lookups", () => {
  assert.equal(
    fs.existsSync(MIGRATION_0002_PATH),
    true,
    "Missing 0002_indexes_and_constraints.sql"
  );
  const sql = fs.readFileSync(MIGRATION_0002_PATH, "utf8");

  const requiredIndexes = [
    "idx_memberships_user_id",
    "idx_workspaces_owner_updated",
    "idx_workspaces_institution_status_updated",
    "idx_workspaces_institution_workflow_updated",
    "idx_workspace_versions_workspace_version",
    "idx_import_batches_workspace_created",
    "idx_extraction_records_batch_review",
    "idx_extraction_records_workspace",
    "idx_constraint_rules_workspace_enabled",
    "idx_audit_events_institution_created",
    "idx_audit_events_workspace_created",
  ];

  for (const idx of requiredIndexes) {
    assert.equal(
      new RegExp(`CREATE INDEX IF NOT EXISTS\\s+${idx}\\b`).test(sql),
      true,
      `Missing required index: ${idx}`
    );
  }
});

test("CP-26 migration enforces ownership FKs, lifecycle states, workflow kinds, and bounds", () => {
  const sql = fs.readFileSync(MIGRATION_0002_PATH, "utf8");

  assert.equal(sql.includes("workspaces_owner_membership_fk"), true);
  assert.equal(
    sql.includes("FOREIGN KEY (institution_id, owner_user_id)"),
    true,
    "Workspaces must enforce owner membership within institution"
  );
  assert.equal(sql.includes("extraction_records_batch_workspace_fk"), true);
  assert.equal(sql.includes("workspaces_version_bounds_check"), true);
  assert.equal(sql.includes("INSERT INTO schema_migrations (version)"), true);
  assert.equal(sql.includes("'0002_indexes_and_constraints'"), true);

  for (const kind of WORKFLOW_KINDS) {
    assert.equal(sql.includes(`'${kind}'`), true, `Missing workflow_kind check value: ${kind}`);
  }
  for (const state of PLAN_LIFECYCLE_STATES) {
    assert.equal(sql.includes(`'${state}'`), true, `Missing lifecycle_state check value: ${state}`);
  }
});
