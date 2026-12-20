import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  BREAKPOINTS,
  COLOR_TOKENS,
  ELEVATION,
  RADII,
  SPACING_SCALE,
  THEME_STRATEGY,
  TYPOGRAPHY_SCALE,
} from "../src/lib/design-tokens.ts";

function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number): number =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

test("globals.css defines required CSS design tokens, theme mappings, focus rings, and reduced motion", () => {
  const cssPath = path.resolve(process.cwd(), "src", "app", "globals.css");
  const css = fs.readFileSync(cssPath, "utf8");

  const requiredVars = [
    "--zf-bg-canvas",
    "--zf-bg-surface",
    "--zf-bg-nav",
    "--zf-text-primary",
    "--zf-text-secondary",
    "--zf-accent",
    "--zf-success",
    "--zf-warning",
    "--zf-danger",
    "--zf-focus-ring",
    "--zf-radius-md",
    "--zf-shadow-md",
    "--zf-space-4",
  ];

  for (const token of requiredVars) {
    assert.equal(css.includes(token), true, `Missing CSS variable ${token} in globals.css`);
  }

  assert.equal(css.includes("@theme inline"), true);
  assert.equal(css.includes(":focus-visible"), true);
  assert.equal(css.includes("prefers-reduced-motion: reduce"), true);
});

test("typed design token scales are complete and non-empty", () => {
  assert.equal(THEME_STRATEGY.defaultTheme, "institutional-light");
  assert.equal(BREAKPOINTS.md, 768);
  assert.equal(BREAKPOINTS.lg, 1024);
  assert.ok(Object.keys(TYPOGRAPHY_SCALE).length >= 6);
  assert.ok(Object.keys(SPACING_SCALE).length >= 8);
  assert.ok(Object.keys(RADII).length >= 5);
  assert.ok(Object.keys(ELEVATION).length >= 3);
});

test("foreground and semantic color tokens meet WCAG AA contrast (>= 4.5:1)", () => {
  const pairs: Array<[string, string, string]> = [
    ["inkPrimary on surface", COLOR_TOKENS.inkPrimary, COLOR_TOKENS.surface],
    ["inkSecondary on surface", COLOR_TOKENS.inkSecondary, COLOR_TOKENS.surface],
    ["inkPrimary on canvas", COLOR_TOKENS.inkPrimary, COLOR_TOKENS.canvas],
    ["accent on surface", COLOR_TOKENS.accent, COLOR_TOKENS.surface],
    ["accent on accentSoft", COLOR_TOKENS.accent, COLOR_TOKENS.accentSoft],
    ["white text on accent button", "#ffffff", COLOR_TOKENS.accent],
    ["success on successSoft", COLOR_TOKENS.success, COLOR_TOKENS.successSoft],
    ["warning on warningSoft", COLOR_TOKENS.warning, COLOR_TOKENS.warningSoft],
    ["danger on dangerSoft", COLOR_TOKENS.danger, COLOR_TOKENS.dangerSoft],
    ["inkInverse on navSurface", COLOR_TOKENS.inkInverse, COLOR_TOKENS.navSurface],
    ["accentBrightOnDark on navSurface", COLOR_TOKENS.accentBrightOnDark, COLOR_TOKENS.navSurface],
  ];

  for (const [label, fg, bg] of pairs) {
    const ratio = contrastRatio(fg, bg);
    assert.ok(ratio >= 4.5, `${label} contrast ${ratio.toFixed(2)} is below 4.5:1`);
  }
});
