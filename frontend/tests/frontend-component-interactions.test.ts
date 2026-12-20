import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { buildWorkspaceExportDownloadUrl } from "../src/lib/cbcs-client.ts";
import {
  autoMapHeaders,
  buildMappedRowValues,
  evaluateMappedPreview,
  generateCsvTemplate,
  parseCsvText,
} from "../src/lib/csv-mapping.ts";
import {
  buildDashboardViewModel,
  filterDashboardItems,
  getLifecycleBadgeVariant,
  SAMPLE_WORKSPACES,
} from "../src/lib/dashboard.ts";
import { parseCsvPreview } from "../src/lib/export-preview.ts";
import {
  createUndoRedoState,
  pushUndoRedoState,
  redoState,
  resetUndoRedoState,
  undoState,
} from "../src/lib/history-stack.ts";
import {
  buildExamSeatsForDimensions,
  createClientUuid,
  createEmptyWorkflowInput,
  validateCourseEntity,
  validateFullWorkflowInput,
} from "../src/lib/manual-entry.ts";
import { getBreadcrumbs, PRIMARY_NAV_ITEMS, WORKFLOW_NAV_ITEMS } from "../src/lib/routes.ts";
import {
  buildWorkspaceCreationRedirectHref,
  isWorkspaceInputMode,
} from "../src/lib/workspace-creation.ts";

const FRONTEND_SRC = path.resolve(process.cwd(), "src");

function readSource(relativePath: string): string {
  return fs.readFileSync(path.join(FRONTEND_SRC, relativePath), "utf8");
}

test("CP-82 navigation: primary/workflow routes and breadcrumbs stay consistent", () => {
  assert.ok(PRIMARY_NAV_ITEMS.some((item) => item.href === "/"));
  assert.ok(PRIMARY_NAV_ITEMS.some((item) => item.href === "/workspace"));
  assert.equal(WORKFLOW_NAV_ITEMS.length, 4);

  for (const item of WORKFLOW_NAV_ITEMS) {
    const crumbs = getBreadcrumbs(item.href);
    assert.ok(crumbs.length >= 2, `Expected breadcrumbs for ${item.href}`);
    assert.equal(crumbs[0]?.href, "/");
    assert.equal(crumbs[crumbs.length - 1]?.href, item.href);
  }

  assert.equal(isWorkspaceInputMode("sample"), true);
  assert.equal(isWorkspaceInputMode("import"), true);
  assert.equal(isWorkspaceInputMode("manual"), true);
  assert.equal(isWorkspaceInputMode("unknown"), false);

  const redirectUrl = buildWorkspaceCreationRedirectHref(
    "course-planner",
    "11111111-1111-4111-8111-111111111111",
    "sample"
  );
  assert.ok(redirectUrl.includes("/workspace/course-planner"));
  assert.ok(redirectUrl.includes("workspaceId=11111111-1111-4111-8111-111111111111"));
  assert.ok(redirectUrl.includes("inputMode=sample"));
});

test("CP-82 forms: CSV template generation, header auto-mapping, and duplicate detection", () => {
  const workflowKinds = [
    "course-planner",
    "exam-seating",
    "student-arrangement",
    "teacher-schedule",
  ] as const;

  for (const kind of workflowKinds) {
    const template = generateCsvTemplate(kind);
    assert.ok(template.content.length > 0, `Template CSV missing for ${kind}`);
    const parsed = parseCsvText(template.content);
    assert.equal(parsed.parseError, undefined);
    assert.ok(parsed.headers.length >= 3, `Expected headers for ${kind}`);

    const mapping = autoMapHeaders(kind, parsed.headers);
    const mappedRows = buildMappedRowValues(kind, parsed.headers, parsed.rows, mapping);
    const preview = evaluateMappedPreview(kind, mappedRows, mapping);

    assert.equal(preview.missingRequiredFields.length, 0);
    assert.equal(preview.duplicateCount, 0);
    assert.equal(preview.isReadyToImport, true);
  }
});

test("CP-82 forms: manual entry validation catches invalid entities and empty workflow inputs", () => {
  const invalidCourse = validateCourseEntity({
    id: "bad-id",
    code: "",
    title: "",
    credits: 0,
    departmentCode: "",
    category: "CORE",
    expectedEnrollment: -5,
    requiredCapabilities: [],
  });
  assert.equal(invalidCourse.ok, false);
  if (!invalidCourse.ok) {
    assert.ok(Object.keys(invalidCourse.fieldErrors).length > 0);
  }

  const seats = buildExamSeatsForDimensions(createClientUuid(), 2, 3);
  assert.equal(seats.length, 6);
  assert.equal(seats[0]?.row, 1);
  assert.equal(seats[0]?.column, 1);

  const emptyPayload = createEmptyWorkflowInput("course-planner");
  const fullValidation = validateFullWorkflowInput(emptyPayload);
  assert.equal(fullValidation.ok, false);
});

test("CP-82 state transitions: undo/redo branching, reset, and dashboard filtering", () => {
  let state = createUndoRedoState<string[]>(["A"]);
  state = pushUndoRedoState(state, ["A", "B"]);
  state = pushUndoRedoState(state, ["A", "B", "C"]);
  assert.equal(state.past.length, 2);
  assert.equal(state.future.length, 0);

  state = undoState(state);
  assert.deepEqual(state.present, ["A", "B"]);
  assert.equal(state.future.length, 1);

  state = pushUndoRedoState(state, ["A", "B", "D"]);
  assert.deepEqual(state.present, ["A", "B", "D"]);
  assert.equal(state.future.length, 0, "Branching edit must clear redo stack");

  state = undoState(state);
  state = redoState(state);
  assert.deepEqual(state.present, ["A", "B", "D"]);

  state = resetUndoRedoState(state, ["FRESH"]);
  assert.equal(state.past.length, 0);
  assert.equal(state.future.length, 0);
  assert.deepEqual(state.present, ["FRESH"]);

  const model = buildDashboardViewModel([]);
  assert.equal(model.mode, "first-time");
  assert.equal(model.items.length, SAMPLE_WORKSPACES.length);

  const filtered = filterDashboardItems(model.items, "exam-seating");
  assert.ok(filtered.every((item) => item.workflowKind === "exam-seating"));

  assert.equal(getLifecycleBadgeVariant("GENERATED"), "accent");
  assert.equal(getLifecycleBadgeVariant("DRAFT"), "neutral");
});

test("CP-82 workspace controls & result views: export URLs and CSV preview parsing", () => {
  const csvUrl = buildWorkspaceExportDownloadUrl("ws-123", 4, "csv");
  const icsUrl = buildWorkspaceExportDownloadUrl("ws-123", 4, "ics");
  const printUrl = buildWorkspaceExportDownloadUrl("ws-123", 4, "print");

  assert.equal(
    csvUrl,
    "/api/v1/workspaces/ws-123/exports?format=csv&expectedVersion=4&download=true"
  );
  assert.equal(
    icsUrl,
    "/api/v1/workspaces/ws-123/exports?format=ics&expectedVersion=4&download=true"
  );
  assert.equal(
    printUrl,
    "/api/v1/workspaces/ws-123/exports?format=print&expectedVersion=4&download=true"
  );

  const parsed = parseCsvPreview("version,title\n4,Alpha\n4,Beta\n4,Gamma", 2);
  assert.deepEqual(parsed.headers, ["version", "title"]);
  assert.equal(parsed.totalRows, 3);
  assert.equal(parsed.truncated, true);
  assert.equal(parsed.rows.length, 2);
});

test("CP-82 error handling & accessibility contracts across interactive components", () => {
  const workbenches = [
    "components/workspace/CbcsInteractiveWorkbench.tsx",
    "components/workspace/TeacherScheduleInteractiveWorkbench.tsx",
    "components/workspace/StudentArrangementInteractiveWorkbench.tsx",
    "components/workspace/ExamSeatingInteractiveWorkbench.tsx",
  ];

  for (const relPath of workbenches) {
    const src = readSource(relPath);
    assert.ok(src.includes("FormSummaryAlert"), `${relPath} must render explicit error alerts`);
    assert.ok(src.includes("UndoRedoAndHistoryPanel"), `${relPath} must render undo/redo history`);
    assert.ok(src.includes("WorkspaceExportBar"), `${relPath} must render export/print bar`);
    assert.ok(src.includes('data-print-hidden="true"'), `${relPath} must hide chrome in print`);
    assert.equal(src.includes("@/server"), false, `${relPath} must not import @/server`);
  }

  const exportDialog = readSource("components/workspace/ExportPreviewDialog.tsx");
  assert.ok(exportDialog.includes('role="tablist"'));
  assert.ok(exportDialog.includes('role="tab"'));
  assert.ok(exportDialog.includes("aria-selected"));
  assert.ok(exportDialog.includes("FormSummaryAlert"));
  assert.ok(exportDialog.includes("Unsaved canvas edits detected"));

  const appShell = readSource("components/layout/AppShell.tsx");
  assert.ok(appShell.includes('data-print-hidden="true"'));
  assert.ok(appShell.includes('aria-label="Primary navigation"'));
  assert.ok(appShell.includes("Skip to main content"));

  const historyPanel = readSource("components/workspace/UndoRedoAndHistoryPanel.tsx");
  assert.ok(historyPanel.includes("onUndo"));
  assert.ok(historyPanel.includes("onRedo"));
  assert.ok(historyPanel.includes("Session Activity"));
  assert.ok(historyPanel.includes("Saved Version History"));
});
