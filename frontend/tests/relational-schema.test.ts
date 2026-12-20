import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const MIGRATION_0001_PATH = path.resolve(
  process.cwd(),
  "..",
  "database",
  "migrations",
  "0001_initial_schema.sql"
);

const REQUIRED_TABLES = [
  "schema_migrations",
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

test("CP-25 initial relational migration exists and defines all core tables", () => {
  assert.equal(fs.existsSync(MIGRATION_0001_PATH), true, "Missing 0001_initial_schema.sql");
  const sql = fs.readFileSync(MIGRATION_0001_PATH, "utf8");

  assert.match(sql, /\bBEGIN;/);
  assert.match(sql, /\bCOMMIT;/);

  for (const table of REQUIRED_TABLES) {
    assert.equal(
      new RegExp(`CREATE TABLE IF NOT EXISTS\\s+${table}\\b`).test(sql),
      true,
      `Missing table definition: ${table}`
    );
  }
});

test("CP-25 migration uses JSONB workflow payloads, UTC TIMESTAMPTZ, and ownership keys", () => {
  const sql = fs.readFileSync(MIGRATION_0001_PATH, "utf8");

  assert.equal(sql.includes("institution_id UUID NOT NULL REFERENCES institutions(id)"), true);
  assert.equal(sql.includes("owner_user_id UUID NOT NULL REFERENCES users(id)"), true);
  assert.equal(sql.includes("workflow_kind TEXT NOT NULL"), true);
  assert.equal(sql.includes("snapshot_json JSONB NOT NULL"), true);
  assert.equal(sql.includes("payload_json JSONB NOT NULL"), true);
  assert.equal(sql.includes("parameters_json JSONB NOT NULL"), true);
  assert.equal(sql.includes("output_json JSONB NOT NULL"), true);
  assert.equal(sql.includes("findings_json JSONB NOT NULL"), true);
  assert.equal(sql.includes("TIMESTAMPTZ NOT NULL DEFAULT NOW()"), true);
  assert.equal(sql.includes("UNIQUE (workspace_id, version_number)"), true);
});
