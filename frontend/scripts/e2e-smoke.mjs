#!/usr/bin/env node
/**
 * Repeatable End-to-End Smoke Suite for ZeroForm AI (CP-83).
 * Verifies all 4 workflows from SSR entry through validation, generation,
 * export, and cleanup, plus key negative paths against a live Next.js server.
 *
 * Usage:
 *   E2E_BASE_URL=http://127.0.0.1:3000 node scripts/e2e-smoke.mjs
 */

import assert from "node:assert/strict";

const BASE_URL = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/+$/, "");

const WORKFLOWS = ["course-planner", "exam-seating", "student-arrangement", "teacher-schedule"];

async function expectPageOk(pathname, expectedSnippet) {
  const res = await fetch(`${BASE_URL}${pathname}`);
  assert.equal(res.status, 200, `Expected 200 for ${pathname}, got ${res.status}`);
  const html = await res.text();
  assert.ok(!html.includes("__next_error__"), `Unexpected Next.js error boundary on ${pathname}`);
  if (expectedSnippet) {
    assert.ok(
      html.includes(expectedSnippet),
      `Expected ${pathname} to contain "${expectedSnippet}"`
    );
  }
  return html;
}

async function run() {
  const createdIds = [];
  const summary = { baseUrl: BASE_URL, workflows: [], negativeChecks: 0 };

  try {
    // 1. Health & public/entry SSR routes
    const healthRes = await fetch(`${BASE_URL}/api/v1/health`);
    assert.equal(healthRes.status, 200, "Health endpoint must return 200");
    const healthJson = await healthRes.json();
    assert.equal(healthJson.data?.status, "ok");

    await expectPageOk("/", "ZeroForm AI");
    await expectPageOk("/workspace", "Operations Workspace Overview");
    await expectPageOk("/workspace/new");

    // 2. All 4 workflow happy paths: create -> SSR active draft -> validate -> generate -> export -> delete
    for (const workflowKind of WORKFLOWS) {
      const title = `CP-83 Smoke ${workflowKind}`;
      const createRes = await fetch(`${BASE_URL}/api/v1/workspaces`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workflowKind, title, loadDemoSeed: true }),
      });
      assert.equal(createRes.status, 201, `Create failed for ${workflowKind}`);
      const created = await createRes.json();
      const wsId = created.data.workspace.id;
      let version = created.data.workspace.currentVersion;
      createdIds.push(wsId);

      // Verify SSR workflow entry route renders the persisted active workspace
      await expectPageOk(
        `/workspace/${workflowKind}?workspaceId=${encodeURIComponent(wsId)}&inputMode=sample`,
        title
      );

      // Validate
      const valRes = await fetch(`${BASE_URL}/api/v1/workspaces/${wsId}/validate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ expectedVersion: version }),
      });
      assert.equal(valRes.status, 200, `Validate failed for ${workflowKind}`);
      version = (await valRes.json()).data.workspaceVersion;

      // Generate deterministic schedule
      const genRes = await fetch(`${BASE_URL}/api/v1/workspaces/${wsId}/generate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ expectedVersion: version }),
      });
      assert.equal(genRes.status, 200, `Generate failed for ${workflowKind}`);
      const genJson = await genRes.json();
      assert.ok(
        genJson.data.schedule.assignments.length > 0,
        `Expected assignments for ${workflowKind}`
      );
      version = genJson.data.workspaceVersion;

      // Export all 3 formats + direct download header check
      for (const format of ["csv", "print", "ics"]) {
        const expRes = await fetch(`${BASE_URL}/api/v1/workspaces/${wsId}/exports`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ expectedVersion: version, format }),
        });
        assert.equal(expRes.status, 200, `Export ${format} failed for ${workflowKind}`);
        const expJson = await expRes.json();
        assert.ok(expJson.data.content.length > 0, `Empty ${format} export for ${workflowKind}`);
      }

      const dlRes = await fetch(
        `${BASE_URL}/api/v1/workspaces/${wsId}/exports?format=csv&expectedVersion=${version}&download=true`
      );
      assert.equal(dlRes.status, 200, `Download CSV failed for ${workflowKind}`);
      assert.equal(dlRes.headers.get("x-content-type-options"), "nosniff");
      assert.ok(dlRes.headers.get("content-disposition")?.includes("attachment;"));

      // Negative check: stale version conflict (409)
      if (workflowKind === "course-planner") {
        const staleRes = await fetch(`${BASE_URL}/api/v1/workspaces/${wsId}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ expectedVersion: 1, title: "Stale Smoke" }),
        });
        assert.equal(staleRes.status, 409, "Expected 409 on stale workspace update");
        summary.negativeChecks += 1;

        const badImportRes = await fetch(`${BASE_URL}/api/v1/workspaces/${wsId}/imports`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            expectedVersion: version,
            fileName: "evil.html",
            mimeType: "text/html",
            content: "<html></html>",
          }),
        });
        assert.equal(badImportRes.status, 415, "Expected 415 on disallowed .html upload");
        summary.negativeChecks += 1;

        const badExtractRes = await fetch(`${BASE_URL}/api/v1/workspaces/${wsId}/extractions`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            expectedVersion: version,
            fileName: "scan.png",
            mimeType: "image/png",
            base64Content: "not!valid*base64",
          }),
        });
        assert.equal(badExtractRes.status, 422, "Expected 422 on malformed base64 upload");
        summary.negativeChecks += 1;
      }

      summary.workflows.push({ workflowKind, finalVersion: version, status: "passed" });
    }

    // 3. Global negative paths: unknown workspace (404) and invalid create payload (422)
    const missingRes = await fetch(
      `${BASE_URL}/api/v1/workspaces/00000000-0000-4000-8000-000000000099`
    );
    assert.equal(missingRes.status, 404, "Expected 404 for unknown workspace");
    summary.negativeChecks += 1;

    const badCreateRes = await fetch(`${BASE_URL}/api/v1/workspaces`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ workflowKind: "invalid-workflow", title: "" }),
    });
    assert.equal(badCreateRes.status, 422, "Expected 422 for invalid create payload");
    summary.negativeChecks += 1;

    process.stdout.write(`${JSON.stringify({ status: "passed", ...summary }, null, 2)}\n`);
  } finally {
    // Always clean up synthetic workspaces created during smoke run
    for (const id of createdIds) {
      await fetch(`${BASE_URL}/api/v1/workspaces/${id}`, { method: "DELETE" }).catch(() => {});
    }
  }
}

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
