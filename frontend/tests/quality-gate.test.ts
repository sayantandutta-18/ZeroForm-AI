import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { buildDefaultStages, runQualityGate } from "../scripts/quality-gate.mjs";

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_ROOT = path.resolve(TEST_DIR, "..");
const REPO_ROOT = path.resolve(FRONTEND_ROOT, "..");

test("CP-85 quality gate runs all release stages and stops immediately on intentional failure", () => {
  const stages = buildDefaultStages({ withInstall: true });
  assert.deepEqual(
    stages.map((s) => s.name),
    ["install", "format", "lint", "typecheck", "test", "build", "preflight"]
  );

  // Happy path: all stages execute and pass
  const passed = runQualityGate(stages, {
    executor: () => ({ status: 0 }),
  });
  assert.equal(passed.status, "passed");
  assert.equal(passed.exitCode, 0);
  assert.equal(passed.failedStage, null);
  assert.ok(passed.stages.every((s) => s.status === "passed"));

  // Intentional failure at typecheck blocks build & preflight
  const failed = runQualityGate(stages, {
    executor: (stage) => ({ status: stage.name === "typecheck" ? 2 : 0 }),
  });
  assert.equal(failed.status, "failed");
  assert.equal(failed.exitCode, 1);
  assert.equal(failed.failedStage, "typecheck");
  assert.equal(failed.stages.find((s) => s.name === "install")?.status, "passed");
  assert.equal(failed.stages.find((s) => s.name === "lint")?.status, "passed");
  assert.equal(failed.stages.find((s) => s.name === "typecheck")?.exitCode, 2);
  assert.equal(failed.stages.find((s) => s.name === "test")?.status, "skipped");
  assert.equal(failed.stages.find((s) => s.name === "build")?.status, "skipped");
  assert.equal(failed.stages.find((s) => s.name === "preflight")?.status, "skipped");
});

test("CP-85 CI workflow runs reproducible install, check, and preflight release gates", () => {
  const ciYaml = fs.readFileSync(path.join(REPO_ROOT, ".github", "workflows", "ci.yml"), "utf8");
  assert.ok(ciYaml.includes("npm ci"));
  assert.ok(ciYaml.includes("npm run check"));
  assert.ok(ciYaml.includes("npm run deploy:preflight"));
});
