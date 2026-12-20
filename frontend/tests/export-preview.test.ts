import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { formatExportMetadataDate, parseCsvPreview } from "../src/lib/export-preview.ts";
import { LocalDemoPersistenceAdapter } from "../src/server/adapters/persistence.local.ts";
import { createServerServices } from "../src/server/services/index.ts";

test("CP-71 parses quoted CSV cells, escaped quotes, and row truncation accurately", () => {
  const csv = [
    "version,courseCode,courseTitle,roomCode,isLocked",
    '4,CS101,"Algorithms, Part ""A""",LH-101,true',
    '4,CS201,"Operating Systems",LH-102,false',
    '4,CS301,"Computer Networks",LH-103,false',
  ].join("\n");

  const parsed = parseCsvPreview(csv, 2);
  assert.deepEqual(parsed.headers, [
    "version",
    "courseCode",
    "courseTitle",
    "roomCode",
    "isLocked",
  ]);
  assert.equal(parsed.totalRows, 3);
  assert.equal(parsed.truncated, true);
  assert.equal(parsed.rows.length, 2);
  assert.deepEqual(parsed.rows[0], ["4", "CS101", 'Algorithms, Part "A"', "LH-101", "true"]);
});

test("CP-71 formats export metadata timestamps cleanly", () => {
  assert.equal(formatExportMetadataDate("2026-12-20T10:00:00.000Z"), "2026-12-20 10:00:00 UTC");
  assert.equal(formatExportMetadataDate("not-a-date"), "not-a-date");
});

test("CP-71 server export artifacts include workflow-specific CSV columns and print HTML metadata", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const services = createServerServices({ adapter });
  const ctx = {
    principal: { isAuthenticated: false, isDemoMode: true },
    requestId: "req-cp71-test",
  };
  const created = await services.workspaces.createWorkspace(ctx, {
    workflowKind: "course-planner",
    title: "CP-71 Export Test",
    loadDemoSeed: true,
  });

  const generated = await services.generation.generateSchedule(ctx, created.workspace.id, {
    expectedVersion: created.workspace.currentVersion,
    preserveLockedAssignments: true,
    maxIterations: 2000,
    timeoutMs: 2000,
  });

  const csvArtifact = await services.exports.exportWorkspace(ctx, created.workspace.id, {
    format: "csv",
    expectedVersion: generated.workspace.currentVersion,
  });
  const parsed = parseCsvPreview(csvArtifact.content);
  assert.equal(csvArtifact.versionNumber, generated.workspace.currentVersion);
  assert.ok(parsed.headers.includes("version"));
  assert.ok(parsed.headers.includes("courseCode"));
  assert.ok(parsed.headers.includes("roomCode"));
  assert.ok(parsed.rows.length > 0);
  assert.equal(parsed.rows[0]?.[0], String(generated.workspace.currentVersion));

  const printArtifact = await services.exports.exportWorkspace(ctx, created.workspace.id, {
    format: "print",
    expectedVersion: generated.workspace.currentVersion,
  });
  assert.ok(printArtifact.content.includes("CP-71 Export Test"));
  assert.ok(printArtifact.content.includes(`v${generated.workspace.currentVersion}`));
});

test("CP-71 globals.css defines @media print stylesheet with page breaks and export-preview stays client-safe", () => {
  const cssPath = path.join(process.cwd(), "src/app/globals.css");
  const cssSource = fs.readFileSync(cssPath, "utf8");
  assert.ok(cssSource.includes("@media print"));
  assert.ok(cssSource.includes("break-inside: avoid"));
  assert.ok(cssSource.includes("table-header-group"));

  const clientFiles = [
    path.join(process.cwd(), "src/lib/export-preview.ts"),
    path.join(process.cwd(), "src/components/workspace/ExportPreviewDialog.tsx"),
  ];
  for (const filePath of clientFiles) {
    const source = fs.readFileSync(filePath, "utf8");
    assert.equal(source.includes("@/server"), false, `${filePath} must not import @/server`);
  }
});
