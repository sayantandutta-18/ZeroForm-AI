import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import nextConfig from "../next.config.ts";
import { createHealthHandlers } from "../src/server/http/index.ts";

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_ROOT = path.resolve(TEST_DIR, "..");
const REPO_ROOT = path.resolve(FRONTEND_ROOT, "..");

const SERVER_ONLY_SECRET_NAMES = [
  "GEMINI_API_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "DATABASE_URL",
  "SESSION_SECRET",
];

const HARDCODED_SECRET_PATTERNS = [
  /AIzaSy[0-9A-Za-z_-]{20,}/,
  /sk_(?:live|test)_[0-9A-Za-z]{16,}/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
];

function walkFiles(dirPath: string): string[] {
  if (!fs.existsSync(dirPath)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".next") continue;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (/\.(ts|tsx|js|jsx|mjs|cjs|json)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

test("CP-75 keeps secrets server-side with zero secret literals or client exposure", () => {
  const clientScanRoots = [
    path.join(FRONTEND_ROOT, "src", "components"),
    path.join(FRONTEND_ROOT, "src", "features"),
    path.join(FRONTEND_ROOT, "src", "types"),
    path.join(FRONTEND_ROOT, "src", "schemas"),
  ];
  const clientFiles = [
    ...clientScanRoots.flatMap(walkFiles),
    ...walkFiles(path.join(FRONTEND_ROOT, "src", "app")).filter(
      (f) => !f.includes(`${path.sep}api${path.sep}`)
    ),
    ...walkFiles(path.join(FRONTEND_ROOT, "src", "lib")).filter((f) => !f.endsWith(".server.ts")),
  ];

  for (const file of clientFiles) {
    const text = fs.readFileSync(file, "utf8");
    for (const secretName of SERVER_ONLY_SECRET_NAMES) {
      assert.equal(
        text.includes(secretName),
        false,
        `Client-reachable file ${path.relative(FRONTEND_ROOT, file)} must not reference ${secretName}`
      );
    }
  }

  const allSourceFiles = walkFiles(path.join(FRONTEND_ROOT, "src"));
  for (const file of allSourceFiles) {
    const text = fs.readFileSync(file, "utf8");
    for (const pattern of HARDCODED_SECRET_PATTERNS) {
      assert.equal(
        pattern.test(text),
        false,
        `Potential hardcoded secret in ${path.relative(FRONTEND_ROOT, file)}`
      );
    }
  }

  // .env.example must contain placeholders only and .gitignore must ignore .env*
  const envExample = fs.readFileSync(path.join(FRONTEND_ROOT, ".env.example"), "utf8");
  for (const pattern of HARDCODED_SECRET_PATTERNS) {
    assert.equal(pattern.test(envExample), false);
  }
  const gitignore = fs.readFileSync(path.join(REPO_ROOT, ".gitignore"), "utf8");
  assert.ok(gitignore.includes(".env"));
});

test("CP-75 enforces security headers across Next config and API responses", async () => {
  assert.equal(nextConfig.poweredByHeader, false);
  assert.equal(typeof nextConfig.headers, "function");
  const rules = await nextConfig.headers!();
  const rootRule = rules.find((r) => r.source === "/:path*");
  const apiRule = rules.find((r) => r.source === "/api/:path*");
  assert.ok(rootRule);
  assert.ok(apiRule);

  const rootHeaderKeys = new Set(rootRule.headers.map((h) => h.key));
  for (const required of [
    "X-Content-Type-Options",
    "X-Frame-Options",
    "Referrer-Policy",
    "Permissions-Policy",
    "Content-Security-Policy",
  ]) {
    assert.ok(rootHeaderKeys.has(required), `Missing Next security header ${required}`);
  }

  const healthRes = await createHealthHandlers().GET(new Request("http://localhost/api/v1/health"));
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get("x-content-type-options"), "nosniff");
  assert.equal(healthRes.headers.get("x-frame-options"), "DENY");
  assert.equal(healthRes.headers.get("cache-control"), "no-store");
  assert.equal(
    healthRes.headers.get("content-security-policy"),
    "default-src 'none'; frame-ancestors 'none'"
  );
});

test("CP-75 verifies production dependencies are minimal and Next.js is patched", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(FRONTEND_ROOT, "package.json"), "utf8")) as {
    dependencies: Record<string, string>;
  };

  assert.deepEqual(Object.keys(pkg.dependencies).sort(), ["next", "react", "react-dom", "zod"]);
  const rawNextVer = pkg.dependencies.next;
  assert.ok(rawNextVer, "Expected next dependency in package.json");
  const nextVer = rawNextVer.replace(/^[^\d]*/, "");
  const [major, minor, patch] = nextVer.split(".").map(Number);
  assert.ok(
    major! > 15 || (major === 15 && (minor! > 5 || (minor === 5 && patch! >= 31))),
    `Expected patched Next.js >=15.5.31, got ${rawNextVer}`
  );
});
