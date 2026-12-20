import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { WORKFLOW_MODULES } from "../src/features/index.ts";

const REQUIRED_ARCHITECTURE_DIRS = [
  "src/app",
  "src/app/api",
  "src/components",
  "src/components/ui",
  "src/components/layout",
  "src/features",
  "src/features/course-planner",
  "src/features/student-arrangement",
  "src/features/exam-seating",
  "src/features/teacher-schedule",
  "src/features/imports",
  "src/features/canvas",
  "src/server",
  "src/server/services",
  "src/server/adapters",
  "src/server/solver",
  "src/schemas",
  "src/types",
  "src/lib",
  "tests",
];

function collectTsFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsFiles(fullPath));
    } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      files.push(fullPath);
    }
  }
  return files;
}

function extractImportSpecifiers(source: string): string[] {
  const specifiers: string[] = [];
  const staticImportRegex = /(?:import|export)\s+(?:type\s+)?[\s\S]*?\sfrom\s+["']([^"']+)["']/g;
  const dynamicImportRegex = /import\(\s*["']([^"']+)["']\s*\)/g;
  for (const match of source.matchAll(staticImportRegex)) {
    if (match[1]) {
      specifiers.push(match[1]);
    }
  }
  for (const match of source.matchAll(dynamicImportRegex)) {
    if (match[1]) {
      specifiers.push(match[1]);
    }
  }
  return specifiers;
}

test("CP-07 application folder architecture directories exist", () => {
  const root = process.cwd();
  for (const relativeDir of REQUIRED_ARCHITECTURE_DIRS) {
    const fullPath = path.join(root, relativeDir);
    assert.equal(fs.existsSync(fullPath), true, `Missing required folder: ${relativeDir}`);
    assert.equal(
      fs.statSync(fullPath).isDirectory(),
      true,
      `Expected directory at: ${relativeDir}`
    );
  }
});

test("WORKFLOW_MODULES registers all four core workflows", () => {
  assert.deepEqual(
    WORKFLOW_MODULES.map((m) => m.id),
    ["course-planner", "student-arrangement", "exam-seating", "teacher-schedule"]
  );
});

test("UI components and features never import server modules or server secrets", () => {
  const uiRoots = [
    path.resolve(process.cwd(), "src", "components"),
    path.resolve(process.cwd(), "src", "features"),
  ];

  for (const dir of uiRoots) {
    for (const filePath of collectTsFiles(dir)) {
      const content = fs.readFileSync(filePath, "utf8");
      for (const specifier of extractImportSpecifiers(content)) {
        assert.equal(
          specifier.includes("/server") || specifier.startsWith("@/server"),
          false,
          `${filePath} must not import server module "${specifier}"`
        );
        assert.equal(
          specifier.includes("env.server"),
          false,
          `${filePath} must not import server env "${specifier}"`
        );
        assert.equal(
          specifier === "next/headers",
          false,
          `${filePath} must not import server-only next/headers`
        );
      }
    }
  }
});

test("deterministic solver modules remain free of UI, adapter, and server env imports", () => {
  const solverDir = path.resolve(process.cwd(), "src", "server", "solver");
  for (const filePath of collectTsFiles(solverDir)) {
    const content = fs.readFileSync(filePath, "utf8");
    for (const specifier of extractImportSpecifiers(content)) {
      assert.equal(
        specifier.startsWith("@/components") ||
          specifier.startsWith("@/features") ||
          specifier.startsWith("@/app"),
        false,
        `Solver file ${filePath} must not import UI module "${specifier}"`
      );
      assert.equal(
        specifier.includes("/adapters") || specifier.includes("env.server"),
        false,
        `Solver file ${filePath} must remain pure and avoid "${specifier}"`
      );
    }
  }
});
