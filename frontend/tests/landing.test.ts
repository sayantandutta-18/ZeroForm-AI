import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const LANDING_FILE = path.resolve(
  process.cwd(),
  "src",
  "components",
  "landing",
  "LandingPageContent.tsx"
);

test("CP-13 landing page component exists and renders required product sections", () => {
  assert.equal(fs.existsSync(LANDING_FILE), true, "Missing LandingPageContent.tsx");
  const source = fs.readFileSync(LANDING_FILE, "utf8");

  const requiredPhrases = [
    "Campus",
    "Reimagined",
    "Explore Platform",
    "Everything Your Campus Needs",
    "From Manual to Intelligent",
    "Scan It",
    "Say It",
    "Drag It",
    "Publish It",
    "Trust &amp; Limitations",
    "AI Proposes; Deterministic Code Validates",
    "Human Review Before Publication",
    "Ready for a Smarter Campus?",
  ];

  for (const phrase of requiredPhrases) {
    assert.equal(source.includes(phrase), true, `Missing landing phrase: ${phrase}`);
  }
});

test("CP-13 landing page links to workspace and workflows without unsupported claims or server secrets", () => {
  const source = fs.readFileSync(LANDING_FILE, "utf8");
  assert.equal(source.includes('href="/workspace"'), true);
  assert.equal(source.includes('href="#how-it-works"'), true);
  assert.equal(source.includes("WORKFLOW_MODULES"), true);

  // SEO.md / CP-13: Do not publish unsupported marketing claims
  const lower = source.toLowerCase();
  assert.equal(lower.includes("90% time saved"), false);
  assert.equal(lower.includes("100% accurate"), false);
  assert.equal(lower.includes("zero clashes guaranteed"), false);

  // Boundary rule: UI component must never import server env or database secrets
  assert.equal(source.includes("env.server"), false);
  assert.equal(source.includes("GEMINI_API_KEY"), false);
  assert.equal(source.includes("DATABASE_URL"), false);
});
