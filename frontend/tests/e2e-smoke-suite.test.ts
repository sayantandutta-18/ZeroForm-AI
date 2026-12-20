import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_ROOT = path.resolve(TEST_DIR, "..");

test("CP-83 E2E smoke suite covers all 4 workflows, SSR routes, exports, negative paths, and cleanup", () => {
  const scriptPath = path.join(FRONTEND_ROOT, "scripts", "e2e-smoke.mjs");
  assert.ok(fs.existsSync(scriptPath), "Expected scripts/e2e-smoke.mjs to exist");
  const content = fs.readFileSync(scriptPath, "utf8");

  for (const workflow of [
    "course-planner",
    "exam-seating",
    "student-arrangement",
    "teacher-schedule",
  ]) {
    assert.ok(content.includes(`"${workflow}"`), `Missing workflow ${workflow} in E2E suite`);
  }

  for (const required of [
    "/api/v1/health",
    "/workspace/new",
    "/validate",
    "/generate",
    "/exports",
    "/imports",
    "/extractions",
    "409",
    "415",
    "422",
    "404",
    'method: "DELETE"',
  ]) {
    assert.ok(content.includes(required), `Missing E2E check for ${required}`);
  }
});
