import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  buildDashboardViewModel,
  filterDashboardItems,
  getDataStateMeta,
  getLifecycleBadgeVariant,
  SAMPLE_WORKSPACES,
} from "../src/lib/dashboard.ts";
import type { WorkspaceSummary } from "../src/types/index.ts";

test("CP-14 first-time dashboard shows sample templates and zero saved items", () => {
  const vm = buildDashboardViewModel([]);
  assert.equal(vm.mode, "first-time");
  assert.equal(vm.hasAnySaved, false);
  assert.equal(vm.savedCount, 0);
  assert.equal(vm.sampleCount, 3);
  assert.equal(vm.unsavedCount, 1);
  assert.equal(vm.items.length, SAMPLE_WORKSPACES.length);
});

test("CP-14 empty dashboard state returns zero items when requested", () => {
  const vm = buildDashboardViewModel([], "empty");
  assert.equal(vm.mode, "empty");
  assert.equal(vm.items.length, 0);
  assert.equal(vm.savedCount, 0);
  assert.equal(vm.sampleCount, 0);
  assert.equal(vm.unsavedCount, 0);
});

test("CP-14 populated dashboard maps saved repository records and sample/unsaved states", () => {
  const persisted: WorkspaceSummary[] = [
    {
      id: "00000000-0000-4000-8000-000000000099",
      workflowKind: "exam-seating",
      title: "Saved Spring Exam Seating",
      status: "VALIDATED",
      currentVersion: 2,
      publishedVersion: 1,
      isDemo: false,
      updatedAt: "2026-12-20T10:00:00Z",
    },
  ];

  const vm = buildDashboardViewModel(persisted);
  assert.equal(vm.mode, "populated");
  assert.equal(vm.hasAnySaved, true);
  assert.equal(vm.savedCount, 1);
  assert.equal(vm.items[0]?.dataState, "saved");

  const populatedDemo = buildDashboardViewModel(persisted, "populated");
  assert.equal(populatedDemo.mode, "populated");
  assert.ok(populatedDemo.savedCount >= 2);
  assert.ok(populatedDemo.sampleCount >= 3);
  assert.ok(populatedDemo.unsavedCount >= 1);
});

test("filterDashboardItems filters cleanly by workflowKind", () => {
  const examOnly = filterDashboardItems(SAMPLE_WORKSPACES, "exam-seating");
  assert.equal(examOnly.length, 1);
  assert.equal(examOnly[0]?.workflowKind, "exam-seating");

  const all = filterDashboardItems(SAMPLE_WORKSPACES, "all");
  assert.equal(all.length, SAMPLE_WORKSPACES.length);
});

test("data-state and lifecycle badge helpers cover all states safely", () => {
  assert.equal(getDataStateMeta("saved").variant, "success");
  assert.equal(getDataStateMeta("sample").variant, "info");
  assert.equal(getDataStateMeta("unsaved").variant, "warning");
  assert.equal(getLifecycleBadgeVariant("VALIDATED"), "success");
  assert.equal(getLifecycleBadgeVariant("NEEDS_REVIEW"), "warning");
  assert.equal(getLifecycleBadgeVariant("SOLVER_FAILED"), "danger");
});

test("WorkspaceDashboard stays decoupled from server secrets and adapters", () => {
  const src = fs.readFileSync(
    path.resolve(process.cwd(), "src", "components", "dashboard", "WorkspaceDashboard.tsx"),
    "utf8"
  );
  assert.equal(src.includes("@/server"), false);
  assert.equal(src.includes("env.server"), false);
});
