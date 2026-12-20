import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  BADGE_VARIANT_CLASSES,
  BUTTON_SIZE_CLASSES,
  BUTTON_VARIANT_CLASSES,
  TOAST_VARIANT_CLASSES,
} from "../src/components/ui/variants.ts";

const UI_DIR = path.resolve(process.cwd(), "src", "components", "ui");

const EXPECTED_UI_FILES = [
  "Badge.tsx",
  "Button.tsx",
  "Card.tsx",
  "Dialog.tsx",
  "DropdownMenu.tsx",
  "Input.tsx",
  "Select.tsx",
  "Skeleton.tsx",
  "Table.tsx",
  "Tabs.tsx",
  "Toast.tsx",
  "Tooltip.tsx",
  "index.ts",
  "variants.ts",
];

function readUiFile(name: string): string {
  return fs.readFileSync(path.join(UI_DIR, name), "utf8");
}

test("CP-11 creates all 12 reusable UI primitive files plus variants and barrel index", () => {
  for (const fileName of EXPECTED_UI_FILES) {
    assert.equal(
      fs.existsSync(path.join(UI_DIR, fileName)),
      true,
      `Missing UI primitive: ${fileName}`
    );
  }
});

test("variant class maps define complete styling tokens for button, badge, and toast primitives", () => {
  assert.deepEqual(Object.keys(BUTTON_VARIANT_CLASSES), [
    "primary",
    "secondary",
    "outline",
    "ghost",
    "danger",
  ]);
  assert.deepEqual(Object.keys(BUTTON_SIZE_CLASSES), ["sm", "md", "lg"]);
  assert.deepEqual(Object.keys(BADGE_VARIANT_CLASSES), [
    "neutral",
    "accent",
    "success",
    "warning",
    "danger",
    "info",
  ]);
  assert.deepEqual(Object.keys(TOAST_VARIANT_CLASSES), ["info", "success", "warning", "danger"]);
});

test("interactive UI primitives implement required ARIA roles, disabled/loading states, and keyboard handlers", () => {
  const buttonSrc = readUiFile("Button.tsx");
  assert.equal(buttonSrc.includes("aria-busy"), true);
  assert.equal(buttonSrc.includes("disabled={isDisabled}"), true);

  const inputSrc = readUiFile("Input.tsx");
  assert.equal(inputSrc.includes("aria-invalid"), true);
  assert.equal(inputSrc.includes("aria-describedby"), true);

  const selectSrc = readUiFile("Select.tsx");
  assert.equal(selectSrc.includes("aria-invalid"), true);
  assert.equal(selectSrc.includes("aria-describedby"), true);

  const dialogSrc = readUiFile("Dialog.tsx");
  assert.equal(dialogSrc.includes('role="dialog"'), true);
  assert.equal(dialogSrc.includes('aria-modal="true"'), true);
  assert.equal(dialogSrc.includes("Escape"), true);

  const tabsSrc = readUiFile("Tabs.tsx");
  assert.equal(tabsSrc.includes('role="tablist"'), true);
  assert.equal(tabsSrc.includes('role="tab"'), true);
  assert.equal(tabsSrc.includes('role="tabpanel"'), true);
  assert.equal(tabsSrc.includes("ArrowRight"), true);
  assert.equal(tabsSrc.includes("ArrowLeft"), true);

  const menuSrc = readUiFile("DropdownMenu.tsx");
  assert.equal(menuSrc.includes('role="menu"'), true);
  assert.equal(menuSrc.includes('role="menuitem"'), true);
  assert.equal(menuSrc.includes("ArrowDown"), true);
  assert.equal(menuSrc.includes("ArrowUp"), true);
  assert.equal(menuSrc.includes("Escape"), true);

  const tooltipSrc = readUiFile("Tooltip.tsx");
  assert.equal(tooltipSrc.includes('role="tooltip"'), true);
  assert.equal(tooltipSrc.includes("onFocus"), true);

  const tableSrc = readUiFile("Table.tsx");
  assert.equal(tableSrc.includes('scope="col"'), true);
  assert.equal(tableSrc.includes("<caption"), true);

  const toastSrc = readUiFile("Toast.tsx");
  assert.equal(toastSrc.includes('aria-label="Dismiss notification"'), true);
});
