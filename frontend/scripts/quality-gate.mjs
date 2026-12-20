#!/usr/bin/env node
/**
 * Single fail-fast CI quality gate runner for ZeroForm AI (CP-85).
 * Runs install (optional), format check, lint, typecheck, unit/integration tests,
 * production build, and deployment preflight. Stops on the first failure so a
 * broken gate explicitly blocks release readiness.
 *
 * Usage:
 *   node scripts/quality-gate.mjs
 *   node scripts/quality-gate.mjs --with-install
 */

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(SCRIPT_DIR, "..");

export function buildDefaultStages(options = {}) {
  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
  const stages = [];

  if (options.withInstall) {
    stages.push({ name: "install", command: npmCmd, args: ["ci"] });
  }

  stages.push(
    { name: "format", command: npmCmd, args: ["run", "format:check"] },
    { name: "lint", command: npmCmd, args: ["run", "lint"] },
    { name: "typecheck", command: npmCmd, args: ["run", "typecheck"] },
    { name: "test", command: npmCmd, args: ["test"] },
    { name: "build", command: npmCmd, args: ["run", "build"] },
    { name: "preflight", command: npmCmd, args: ["run", "deploy:preflight"] }
  );

  return stages;
}

export function runQualityGate(stages, options = {}) {
  const cwd = options.cwd ?? FRONTEND_DIR;
  const executor =
    options.executor ??
    ((stage) =>
      spawnSync(stage.command, stage.args, {
        cwd,
        stdio: "inherit",
        shell: process.platform === "win32",
      }));

  const results = [];
  let failedStage = null;

  for (const stage of stages) {
    if (failedStage !== null) {
      results.push({ name: stage.name, status: "skipped", durationMs: 0, exitCode: null });
      continue;
    }

    const startedAt = Date.now();
    const outcome = executor(stage);
    const durationMs = Date.now() - startedAt;
    const exitCode = outcome?.status ?? 1;

    if (exitCode === 0) {
      results.push({ name: stage.name, status: "passed", durationMs, exitCode: 0 });
    } else {
      failedStage = stage.name;
      results.push({ name: stage.name, status: "failed", durationMs, exitCode });
    }
  }

  return {
    status: failedStage === null ? "passed" : "failed",
    exitCode: failedStage === null ? 0 : 1,
    failedStage,
    stages: results,
  };
}

const isMainModule =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  const withInstall = process.argv.includes("--with-install");
  const report = runQualityGate(buildDefaultStages({ withInstall }));
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  process.exit(report.exitCode);
}
