import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { getBreadcrumbs, PRIMARY_NAV_ITEMS, WORKFLOW_NAV_ITEMS } from "../src/lib/routes.ts";

const EXPECTED_ROUTE_DIRS = [
  "src/app",
  "src/app/workspace",
  "src/app/workspace/new",
  "src/app/workspace/imports",
  "src/app/workspace/manual",
  "src/app/workspace/course-planner",
  "src/app/workspace/student-arrangement",
  "src/app/workspace/exam-seating",
  "src/app/workspace/teacher-schedule",
];

test("all CP-10/CP-15/CP-41/CP-43 routes have page.tsx and loading.tsx files", () => {
  for (const dir of EXPECTED_ROUTE_DIRS) {
    assert.equal(
      fs.existsSync(path.resolve(process.cwd(), dir, "page.tsx")),
      true,
      `Missing page.tsx in ${dir}`
    );
    assert.equal(
      fs.existsSync(path.resolve(process.cwd(), dir, "loading.tsx")),
      true,
      `Missing loading.tsx in ${dir}`
    );
  }
});

test("workspace layout enforces noindex and nofollow robots metadata", () => {
  const layoutSource = fs.readFileSync(
    path.resolve(process.cwd(), "src/app/workspace/layout.tsx"),
    "utf8"
  );
  assert.equal(layoutSource.includes("index: false"), true);
  assert.equal(layoutSource.includes("follow: false"), true);
});

test("AppShell has no disabled placeholder navigation controls left in CP-10", () => {
  const shellSource = fs.readFileSync(
    path.resolve(process.cwd(), "src/components/layout/AppShell.tsx"),
    "utf8"
  );
  assert.equal(shellSource.includes('aria-disabled="true"'), false);
  assert.equal(shellSource.includes("PRIMARY_NAV_ITEMS"), true);
  assert.equal(shellSource.includes("WORKFLOW_NAV_ITEMS"), true);
});

test("navigation items cover all 9 real routes with no duplicate hrefs", () => {
  const allHrefs = [...PRIMARY_NAV_ITEMS, ...WORKFLOW_NAV_ITEMS].map((item) => item.href);
  assert.equal(new Set(allHrefs).size, 9);
  assert.deepEqual(allHrefs, [
    "/",
    "/workspace",
    "/workspace/new",
    "/workspace/imports",
    "/workspace/manual",
    "/workspace/course-planner",
    "/workspace/student-arrangement",
    "/workspace/exam-seating",
    "/workspace/teacher-schedule",
  ]);
});

test("getBreadcrumbs computes accurate hierarchy across all routes", () => {
  assert.deepEqual(getBreadcrumbs("/"), [{ label: "Home", href: "/", isCurrent: true }]);
  assert.deepEqual(getBreadcrumbs("/workspace"), [
    { label: "Home", href: "/", isCurrent: false },
    { label: "Workspace", href: "/workspace", isCurrent: true },
  ]);
  assert.deepEqual(getBreadcrumbs("/workspace/new"), [
    { label: "Home", href: "/", isCurrent: false },
    { label: "Workspace", href: "/workspace", isCurrent: false },
    { label: "Create Workspace", href: "/workspace/new", isCurrent: true },
  ]);
  assert.deepEqual(getBreadcrumbs("/workspace/course-planner"), [
    { label: "Home", href: "/", isCurrent: false },
    { label: "Workspace", href: "/workspace", isCurrent: false },
    { label: "CBCS Course Planner", href: "/workspace/course-planner", isCurrent: true },
  ]);
  assert.deepEqual(getBreadcrumbs("/workspace/exam-seating/"), [
    { label: "Home", href: "/", isCurrent: false },
    { label: "Workspace", href: "/workspace", isCurrent: false },
    { label: "Exam Seating Arrangement", href: "/workspace/exam-seating", isCurrent: true },
  ]);
});
