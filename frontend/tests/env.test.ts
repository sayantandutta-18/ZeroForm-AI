import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { EnvConfigError, validatePublicEnv } from "../src/lib/env.public.ts";
import { getSafeEnvSummary, validateServerEnv } from "../src/lib/env.server.ts";

const SERVER_ONLY_SECRET_NAMES = [
  "DATABASE_URL",
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "GEMINI_API_KEY",
  "SESSION_SECRET",
];

function collectFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(fullPath));
    } else {
      results.push(fullPath);
    }
  }
  return results;
}

test("validates default local demo environment without external secrets", () => {
  const env = validateServerEnv({});
  assert.equal(env.appName, "ZeroForm AI");
  assert.equal(env.appUrl, "http://localhost:3000");
  assert.equal(env.demoMode, true);
  assert.equal(env.persistenceProvider, "local");
  assert.equal(env.aiProvider, "none");
});

test("fails with clear safe error when supabase persistence variables are missing", () => {
  assert.throws(
    () =>
      validateServerEnv({
        PERSISTENCE_PROVIDER: "supabase",
      }),
    (error: unknown) => {
      assert.ok(error instanceof EnvConfigError);
      assert.deepEqual(error.missingKeys, [
        "DATABASE_URL",
        "SUPABASE_URL",
        "SUPABASE_SERVICE_ROLE_KEY",
      ]);
      assert.match(error.message, /DATABASE_URL/);
      assert.match(error.message, /SUPABASE_URL/);
      assert.match(error.message, /SUPABASE_SERVICE_ROLE_KEY/);
      return true;
    }
  );
});

test("fails with clear safe error when gemini AI provider is enabled without key", () => {
  assert.throws(
    () =>
      validateServerEnv({
        AI_PROVIDER: "gemini",
      }),
    (error: unknown) => {
      assert.ok(error instanceof EnvConfigError);
      assert.deepEqual(error.missingKeys, ["GEMINI_API_KEY"]);
      assert.match(error.message, /GEMINI_API_KEY/);
      return true;
    }
  );
});

test("allows local demo preview in production build without SESSION_SECRET", () => {
  const env = validateServerEnv({
    NODE_ENV: "production",
    NEXT_PUBLIC_DEMO_MODE: "true",
    PERSISTENCE_PROVIDER: "local",
  });
  assert.equal(env.nodeEnv, "production");
  assert.equal(env.demoMode, true);
});

test("enforces SESSION_SECRET in non-demo production without leaking secret values in error messages", () => {
  assert.throws(
    () =>
      validateServerEnv({
        NODE_ENV: "production",
        NEXT_PUBLIC_DEMO_MODE: "false",
      }),
    (error: unknown) => {
      assert.ok(error instanceof EnvConfigError);
      assert.deepEqual(error.missingKeys, ["SESSION_SECRET"]);
      return true;
    }
  );

  const shortSecretValue = "short-secret-only-20";
  assert.throws(
    () =>
      validateServerEnv({
        NODE_ENV: "production",
        NEXT_PUBLIC_DEMO_MODE: "false",
        SESSION_SECRET: shortSecretValue,
      }),
    (error: unknown) => {
      assert.ok(error instanceof EnvConfigError);
      assert.deepEqual(error.invalidKeys, ["SESSION_SECRET"]);
      assert.equal(error.message.includes(shortSecretValue), false);
      return true;
    }
  );
});

test("rejects invalid public URL and boolean flag values", () => {
  assert.throws(
    () =>
      validatePublicEnv({
        NEXT_PUBLIC_APP_URL: "not-a-valid-url",
      }),
    (error: unknown) => {
      assert.ok(error instanceof EnvConfigError);
      assert.deepEqual(error.invalidKeys, ["NEXT_PUBLIC_APP_URL"]);
      return true;
    }
  );

  assert.throws(
    () =>
      validatePublicEnv({
        NEXT_PUBLIC_DEMO_MODE: "maybe",
      }),
    (error: unknown) => {
      assert.ok(error instanceof EnvConfigError);
      assert.deepEqual(error.invalidKeys, ["NEXT_PUBLIC_DEMO_MODE"]);
      return true;
    }
  );
});

test("getSafeEnvSummary never exposes raw secret values", () => {
  const secretToken = "synthetic-super-secret-value-for-testing-123456";
  const env = validateServerEnv({
    PERSISTENCE_PROVIDER: "supabase",
    DATABASE_URL: "postgresql://user:pass@localhost:5432/zeroform",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: secretToken,
    AI_PROVIDER: "gemini",
    GEMINI_API_KEY: "synthetic-gemini-key-test",
    SESSION_SECRET: secretToken,
  });

  const summary = getSafeEnvSummary(env);
  const serialized = JSON.stringify(summary);

  assert.equal(summary.databaseConfigured, true);
  assert.equal(summary.aiConfigured, true);
  assert.equal(summary.sessionSecretConfigured, true);
  assert.equal(serialized.includes(secretToken), false);
  assert.equal(serialized.includes("synthetic-gemini-key-test"), false);
  assert.equal(serialized.includes("postgresql://"), false);
});

test("client components and built static bundles do not reference server-only env secrets", () => {
  const srcDir = path.resolve(process.cwd(), "src");
  for (const filePath of collectFiles(srcDir)) {
    if (!filePath.endsWith(".ts") && !filePath.endsWith(".tsx")) {
      continue;
    }
    const content = fs.readFileSync(filePath, "utf8");
    const isClientFile =
      content.trimStart().startsWith('"use client"') ||
      content.trimStart().startsWith("'use client'");
    if (isClientFile) {
      assert.equal(content.includes("env.server"), false, `${filePath} imports env.server`);
      for (const secretKey of SERVER_ONLY_SECRET_NAMES) {
        assert.equal(content.includes(secretKey), false, `${filePath} references ${secretKey}`);
      }
    }
  }

  const staticDir = path.resolve(process.cwd(), ".next", "static");
  for (const filePath of collectFiles(staticDir)) {
    if (!filePath.endsWith(".js")) {
      continue;
    }
    const content = fs.readFileSync(filePath, "utf8");
    for (const secretKey of SERVER_ONLY_SECRET_NAMES) {
      assert.equal(
        content.includes(secretKey),
        false,
        `Client bundle ${filePath} leaked secret key name ${secretKey}`
      );
    }
  }
});
