import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import nextConfig from "../next.config.ts";
import { createHealthHandlers } from "../src/server/http/index.ts";

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_ROOT = path.resolve(TEST_DIR, "..");
const REPO_ROOT = path.resolve(FRONTEND_ROOT, "..");

test("CP-86 configures reproducible Next.js, Vercel, Docker, CI, and SQL migration deployment settings", () => {
  assert.equal(nextConfig.reactStrictMode, true);
  assert.equal(nextConfig.poweredByHeader, false);
  assert.equal(path.resolve(nextConfig.outputFileTracingRoot ?? ""), path.resolve(FRONTEND_ROOT));

  const vercelJson = JSON.parse(
    fs.readFileSync(path.join(FRONTEND_ROOT, "vercel.json"), "utf8")
  ) as { framework: string; installCommand: string; buildCommand: string };
  assert.equal(vercelJson.framework, "nextjs");
  assert.equal(vercelJson.installCommand, "npm ci");
  assert.equal(vercelJson.buildCommand, "npm run check");

  const dockerfile = fs.readFileSync(path.join(FRONTEND_ROOT, "Dockerfile"), "utf8");
  assert.ok(dockerfile.includes("FROM node:24-alpine"));
  assert.ok(dockerfile.includes("/api/v1/health"));
  assert.ok(dockerfile.includes("USER nextjs"));

  const dockerignore = fs.readFileSync(path.join(FRONTEND_ROOT, ".dockerignore"), "utf8");
  assert.ok(dockerignore.includes(".env"));
  assert.ok(dockerignore.includes("node_modules"));

  const prodEnvTemplate = fs.readFileSync(
    path.join(FRONTEND_ROOT, ".env.production.example"),
    "utf8"
  );
  assert.ok(prodEnvTemplate.includes('NEXT_PUBLIC_DEMO_MODE="false"'));
  assert.ok(prodEnvTemplate.includes('PERSISTENCE_PROVIDER="supabase"'));
  assert.ok(prodEnvTemplate.includes('SESSION_SECRET=""'));
  assert.equal(/AIzaSy|sk_live_|BEGIN PRIVATE KEY/.test(prodEnvTemplate), false);

  const ciWorkflow = fs.readFileSync(
    path.join(REPO_ROOT, ".github", "workflows", "ci.yml"),
    "utf8"
  );
  assert.ok(ciWorkflow.includes("npm run check"));
  assert.ok(ciWorkflow.includes("npm run deploy:preflight"));
});

test("CP-86 deploy:preflight validates migrations, templates, and health contract without publishing", async () => {
  const output = execFileSync(
    process.execPath,
    [path.join(FRONTEND_ROOT, "scripts", "deploy-preflight.mjs")],
    { encoding: "utf8" }
  );
  const summary = JSON.parse(output) as {
    status: string;
    migrationsOrder: string[];
    healthCheckPath: string;
  };
  assert.equal(summary.status, "ok");
  assert.deepEqual(summary.migrationsOrder, [
    "0001_initial_schema.sql",
    "0002_indexes_and_constraints.sql",
    "0003_rls_and_access_policies.sql",
  ]);
  assert.equal(summary.healthCheckPath, "/api/v1/health");

  const healthRes = await createHealthHandlers().GET(new Request("http://localhost/api/v1/health"));
  assert.equal(healthRes.status, 200);
  const body = (await healthRes.json()).data;
  assert.equal(body.status, "ok");
  assert.ok(body.persistence);
  assert.ok(body.environment);
  assert.ok(body.dataHandling);
});
