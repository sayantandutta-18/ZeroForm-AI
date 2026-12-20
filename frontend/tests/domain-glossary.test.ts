import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { WORKFLOW_MODULES } from "../src/features/index.ts";
import { PLAN_LIFECYCLE_STATES } from "../src/types/index.ts";

const GLOSSARY_PATH = path.resolve(
  process.cwd(),
  "..",
  "docs",
  "03-architecture",
  "DOMAIN_MODEL_AND_GLOSSARY.md"
);

test("CP-21 domain glossary exists and defines required entities and ER diagram", () => {
  assert.equal(fs.existsSync(GLOSSARY_PATH), true, "Missing DOMAIN_MODEL_AND_GLOSSARY.md");
  const glossary = fs.readFileSync(GLOSSARY_PATH, "utf8");

  const requiredSectionsAndEntities = [
    "Institution",
    "User",
    "Membership",
    "Workspace",
    "WorkspaceVersion",
    "ImportBatch",
    "InputDataset",
    "ExtractionRecord",
    "ConstraintRule",
    "GeneratedSchedule",
    "AllocationAssignment",
    "ValidationReport",
    "ValidationFinding",
    "ApprovalRecord",
    "AuditEvent",
    "erDiagram",
    "Ownership & Tenant Isolation",
    "Lifecycle State Machine",
    "Deletion & Retention Behavior",
  ];

  for (const token of requiredSectionsAndEntities) {
    assert.equal(
      glossary.includes(token),
      true,
      `DOMAIN_MODEL_AND_GLOSSARY.md must define "${token}"`
    );
  }
});

test("CP-21 domain glossary covers every WorkflowKind and PlanLifecycleState", () => {
  const glossary = fs.readFileSync(GLOSSARY_PATH, "utf8");

  for (const workflow of WORKFLOW_MODULES) {
    assert.equal(
      glossary.includes(workflow.id),
      true,
      `DOMAIN_MODEL_AND_GLOSSARY.md must document workflow "${workflow.id}"`
    );
    assert.equal(
      glossary.includes(workflow.href),
      true,
      `DOMAIN_MODEL_AND_GLOSSARY.md must document route "${workflow.href}"`
    );
  }

  assert.equal(PLAN_LIFECYCLE_STATES.length, 14, "Expected all 14 PlanLifecycleState values");
  for (const state of PLAN_LIFECYCLE_STATES) {
    assert.equal(
      glossary.includes(state),
      true,
      `DOMAIN_MODEL_AND_GLOSSARY.md must document lifecycle state "${state}"`
    );
  }
});
