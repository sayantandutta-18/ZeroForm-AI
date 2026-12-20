import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const REQUIRED_SHELL_FILES = [
  "src/app/layout.tsx",
  "src/app/loading.tsx",
  "src/app/error.tsx",
  "src/app/global-error.tsx",
  "src/app/not-found.tsx",
  "src/components/layout/AppShell.tsx",
  "src/components/layout/ShellLoadingState.tsx",
];

function readSrc(relativePath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relativePath), "utf8");
}

test("CP-09 shared shell, loading, error, global-error, and not-found files exist", () => {
  for (const file of REQUIRED_SHELL_FILES) {
    const fullPath = path.resolve(process.cwd(), file);
    assert.equal(fs.existsSync(fullPath), true, `Missing required shell file: ${file}`);
  }
});

test("AppShell provides accessible skip link, responsive drawer controls, and no dead placeholder hrefs", () => {
  const shellSource = readSrc("src/components/layout/AppShell.tsx");
  assert.equal(shellSource.includes('href="#main-content"'), true);
  assert.equal(shellSource.includes('id="main-content"'), true);
  assert.equal(shellSource.includes("aria-expanded={mobileNavOpen}"), true);
  assert.equal(shellSource.includes('aria-controls="mobile-sidebar-drawer"'), true);
  assert.equal(shellSource.includes('aria-current={active ? "page" : undefined}'), true);
  assert.equal(shellSource.includes('href="#"'), false);
});

test("error and global-error boundaries never expose raw stack traces or env secrets", () => {
  for (const errorFile of ["src/app/error.tsx", "src/app/global-error.tsx"]) {
    const source = readSrc(errorFile);
    assert.equal(source.includes("error.stack"), false, `${errorFile} must not expose error.stack`);
    assert.equal(source.includes("process.env"), false, `${errorFile} must not read process.env`);
    assert.equal(source.includes("reset()"), true, `${errorFile} must offer recovery reset()`);
  }
  const routeErrorSource = readSrc("src/app/error.tsx");
  assert.equal(routeErrorSource.includes('router.push("/")'), true);
  assert.equal(routeErrorSource.includes("router.refresh()"), true);
});

test("root layout configures metadataBase, title template, and AppShell wrapper", () => {
  const layoutSource = readSrc("src/app/layout.tsx");
  assert.equal(layoutSource.includes("metadataBase"), true);
  assert.equal(layoutSource.includes("template:"), true);
  assert.equal(layoutSource.includes("<AppShell"), true);
});
