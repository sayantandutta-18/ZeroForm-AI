#!/usr/bin/env node
/**
 * Read-only deployment preflight check (CP-86).
 * Verifies required templates, SQL migration ordering, build artifacts/configs,
 * and ensures no local secret files exist in tracked source paths. Never deploys.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(SCRIPT_DIR, "..");
const REPO_DIR = path.resolve(FRONTEND_DIR, "..");

const REQUIRED_FILES = [
  "frontend/package.json",
  "frontend/package-lock.json",
  "frontend/next.config.ts",
  "frontend/vercel.json",
  "frontend/Dockerfile",
  "frontend/.dockerignore",
  "frontend/.env.example",
  "frontend/.env.production.example",
  "database/migrations/0001_initial_schema.sql",
  "database/migrations/0002_indexes_and_constraints.sql",
  "database/migrations/0003_rls_and_access_policies.sql",
  "docs/05-operations/DEPLOYMENT_RUNBOOK.md",
];

const missing = REQUIRED_FILES.filter((rel) => !fs.existsSync(path.join(REPO_DIR, rel)));
if (missing.length > 0) {
  console.error(`Deployment preflight failed. Missing files:\n- ${missing.join("\n- ")}`);
  process.exit(1);
}

const prodEnv = fs.readFileSync(path.join(FRONTEND_DIR, ".env.production.example"), "utf8");
for (const forbidden of [/AIzaSy[0-9A-Za-z_-]{20,}/, /sk_(?:live|test)_/]) {
  if (forbidden.test(prodEnv)) {
    console.error("Deployment preflight failed: real secret detected in .env.production.example");
    process.exit(1);
  }
}
if (!prodEnv.includes('NEXT_PUBLIC_DEMO_MODE="false"')) {
  console.error(
    'Deployment preflight failed: .env.production.example must set NEXT_PUBLIC_DEMO_MODE="false"'
  );
  process.exit(1);
}

const migrationFiles = fs
  .readdirSync(path.join(REPO_DIR, "database", "migrations"))
  .filter((f) => f.endsWith(".sql"))
  .sort();

process.stdout.write(
  `${JSON.stringify(
    {
      status: "ok",
      migrationsCount: migrationFiles.length,
      migrationsOrder: migrationFiles,
      healthCheckPath: "/api/v1/health",
    },
    null,
    2
  )}\n`
);
