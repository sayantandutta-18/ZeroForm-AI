import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { getWorkflowModule, WORKFLOW_MODULES } from "../src/features/index.ts";
import {
  summarizeConstraints,
  summarizeResultsCanvas,
  summarizeValidation,
  summarizeWorkflowInputs,
} from "../src/lib/workspace-layout.ts";
import { getWorkflowSeedPreset } from "../src/server/seeds/index.ts";
import type { GeneratedSchedule, InputDataset, ValidationReport } from "../src/types/index.ts";

test("CP-16 summarizes all 4 workflow datasets with distinct domain metrics and records", () => {
  const headings = new Set<string>();

  for (const workflow of WORKFLOW_MODULES) {
    const preset = getWorkflowSeedPreset(workflow.id, "standard");
    const dataset: InputDataset = {
      id: "10000000-0000-4000-8000-000000000001",
      workspaceId: "10000000-0000-4000-8000-000000000002",
      versionNumber: 1,
      workflowKind: workflow.id,
      payload: preset.inputPayload,
      sourceBatchIds: [],
      normalizationWarnings: [],
      updatedAt: "2026-12-20T00:00:00.000Z",
    };

    const inputSummary = summarizeWorkflowInputs(workflow.id, dataset);
    assert.equal(inputSummary.hasData, true);
    assert.ok(inputSummary.metrics.length >= 3);
    assert.ok(inputSummary.rows.length > 0);
    headings.add(inputSummary.entityHeading);

    const constraintSummary = summarizeConstraints(preset.constraints);
    assert.equal(constraintSummary.totalCount, preset.constraints.length);
    assert.ok(constraintSummary.hardRules.length > 0);

    const resultsSummary = summarizeResultsCanvas(workflow, dataset, null);
    assert.equal(resultsSummary.state, "ready");

    const validationSummary = summarizeValidation(dataset, preset.constraints, null);
    assert.equal(validationSummary.status, "ready");
    assert.equal(validationSummary.readinessChecks[0]?.passed, true);
  }

  assert.equal(headings.size, 4, "Each workflow must retain its own domain input heading");
});

test("CP-16 handles empty datasets, generated outputs, and validation findings explicitly", () => {
  const examWorkflow = getWorkflowModule("exam-seating");
  const emptyInput = summarizeWorkflowInputs("exam-seating", null);
  assert.equal(emptyInput.hasData, false);
  assert.equal(emptyInput.rows.length, 0);

  const emptyResults = summarizeResultsCanvas(examWorkflow, null, null);
  assert.equal(emptyResults.state, "empty");

  const emptyValidation = summarizeValidation(null, [], null);
  assert.equal(emptyValidation.status, "needs_input");

  const fakeSchedule: GeneratedSchedule<"exam-seating"> = {
    id: "20000000-0000-4000-8000-000000000001",
    workspaceId: "20000000-0000-4000-8000-000000000002",
    versionNumber: 2,
    workflowKind: "exam-seating",
    status: "completed",
    output: {
      workflowKind: "exam-seating",
      allocations: [
        {
          assignmentId: "20000000-0000-4000-8000-000000000003",
          candidateId: "20000000-0000-4000-8000-000000000004",
          candidateNumber: "EX-101",
          roomId: "20000000-0000-4000-8000-000000000005",
          seatId: "20000000-0000-4000-8000-000000000006",
          seatLabel: "A1",
          isLocked: true,
        },
      ],
      unseatedCandidateIds: [],
    },
    assignments: [],
    hardConstraintsPassed: true,
    softScore: 98,
    explanations: ["All candidates placed with cohort separation."],
    metadata: {
      solverVersion: "exam-v1",
      durationMs: 14,
      iterations: 20,
      algorithm: "deterministic-backtrack",
      timedOut: false,
      constraintSetHash: "abc123",
      aiAssisted: false,
      generatedBy: "00000000-0000-4000-8000-000000000002",
      generatedAt: "2026-12-20T00:00:00.000Z",
    },
  };

  const generatedResults = summarizeResultsCanvas(examWorkflow, null, fakeSchedule);
  assert.equal(generatedResults.state, "generated");
  assert.equal(generatedResults.rows.length, 1);
  assert.match(generatedResults.rows[0]?.primary ?? "", /EX-101/);

  const report: ValidationReport = {
    id: "20000000-0000-4000-8000-000000000007",
    workspaceId: "20000000-0000-4000-8000-000000000002",
    versionNumber: 2,
    validatorVersion: "val-v1",
    isValid: false,
    hardViolationCount: 1,
    softWarningCount: 0,
    findings: [
      {
        id: "20000000-0000-4000-8000-000000000008",
        ruleCode: "EXAM_GAP_01",
        severity: "error",
        entityRefs: [],
        message: "Adjacent candidates share cohort",
        explanation: "Bench A1 and A2 must maintain minimum 1 empty seat gap.",
        suggestedAction: "Move candidate EX-102 to row B.",
      },
    ],
    validatedAt: "2026-12-20T00:00:00.000Z",
  };

  const validationIssues = summarizeValidation(null, [], report);
  assert.equal(validationIssues.status, "issues");
  assert.equal(validationIssues.hardViolationCount, 1);
  assert.equal(validationIssues.findings.length, 1);
});

test("CP-16 shared workspace components and layout library contain no server imports", () => {
  const layoutHelper = fs.readFileSync(
    path.resolve(process.cwd(), "src", "lib", "workspace-layout.ts"),
    "utf8"
  );
  assert.equal(layoutHelper.includes("@/server"), false);
  assert.equal(layoutHelper.includes("env.server"), false);

  const workspaceDir = path.resolve(process.cwd(), "src", "components", "workspace");
  for (const fileName of fs.readdirSync(workspaceDir)) {
    const src = fs.readFileSync(path.join(workspaceDir, fileName), "utf8");
    assert.equal(src.includes("@/server"), false, `${fileName} must not import @/server`);
    assert.equal(src.includes("env.server"), false, `${fileName} must not import env.server`);
  }
});
