import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { validateFormValues, validateSingleField } from "../src/lib/form-validation.ts";
import { createWorkspaceRequestSchema, SCHEMA_LIMITS } from "../src/schemas/index.ts";

const UI_DIR = path.resolve(process.cwd(), "src", "components", "ui");

test("CP-12 form validation components exist and enforce accessibility contracts", () => {
  const expectedFiles = [
    "FormFieldWrapper.tsx",
    "FormSummaryAlert.tsx",
    "Textarea.tsx",
    "useZodForm.ts",
    "FormValidationShowcase.tsx",
  ];
  for (const file of expectedFiles) {
    assert.equal(fs.existsSync(path.join(UI_DIR, file)), true, `Missing CP-12 file: ${file}`);
  }

  const wrapperSrc = fs.readFileSync(path.join(UI_DIR, "FormFieldWrapper.tsx"), "utf8");
  assert.equal(wrapperSrc.includes('role="alert"'), true);
  assert.equal(wrapperSrc.includes("(required)"), true);

  const summarySrc = fs.readFileSync(path.join(UI_DIR, "FormSummaryAlert.tsx"), "utf8");
  assert.equal(summarySrc.includes('role="alert"'), true);
  assert.equal(summarySrc.includes('role="status"'), true);

  for (const controlFile of ["Input.tsx", "Select.tsx", "Textarea.tsx"]) {
    const src = fs.readFileSync(path.join(UI_DIR, controlFile), "utf8");
    assert.equal(
      src.includes("FormFieldWrapper"),
      true,
      `${controlFile} should reuse FormFieldWrapper`
    );
    assert.equal(src.includes("aria-required"), true, `${controlFile} must support aria-required`);
    assert.equal(src.includes("aria-invalid"), true, `${controlFile} must support aria-invalid`);
  }
});

test("validateFormValues accepts valid workspace creation payloads", () => {
  const result = validateFormValues(createWorkspaceRequestSchema, {
    workflowKind: "course-planner",
    title: "Fall 2026 Computer Science",
    description: "Department CBCS timetable draft",
    loadDemoSeed: true,
  });

  assert.equal(result.valid, true);
  if (result.valid) {
    assert.equal(result.data.workflowKind, "course-planner");
    assert.equal(result.data.title, "Fall 2026 Computer Science");
  }
});

test("validateFormValues rejects empty and invalid payloads with clear fieldErrors", () => {
  const emptyResult = validateFormValues(createWorkspaceRequestSchema, {
    workflowKind: "course-planner",
    title: "",
  });
  assert.equal(emptyResult.valid, false);
  if (!emptyResult.valid) {
    assert.ok(emptyResult.fieldErrors.title);
    assert.match(emptyResult.formError, /invalid/i);
  }

  const invalidWorkflow = validateFormValues(createWorkspaceRequestSchema, {
    workflowKind: "unknown-flow",
    title: "Valid Title",
  });
  assert.equal(invalidWorkflow.valid, false);
  if (!invalidWorkflow.valid) {
    assert.ok(invalidWorkflow.fieldErrors.workflowKind);
  }
});

test("validateFormValues enforces exact SCHEMA_LIMITS boundary values", () => {
  const tooShort = validateFormValues(createWorkspaceRequestSchema, {
    workflowKind: "exam-seating",
    title: "A".repeat(SCHEMA_LIMITS.titleMin - 1),
  });
  assert.equal(tooShort.valid, false);
  if (!tooShort.valid) {
    assert.ok(tooShort.fieldErrors.title);
  }

  const minExact = validateFormValues(createWorkspaceRequestSchema, {
    workflowKind: "exam-seating",
    title: "A".repeat(SCHEMA_LIMITS.titleMin),
  });
  assert.equal(minExact.valid, true);

  const maxExact = validateFormValues(createWorkspaceRequestSchema, {
    workflowKind: "exam-seating",
    title: "A".repeat(SCHEMA_LIMITS.titleMax),
    description: "D".repeat(SCHEMA_LIMITS.descriptionMax),
  });
  assert.equal(maxExact.valid, true);

  const tooLongTitle = validateFormValues(createWorkspaceRequestSchema, {
    workflowKind: "exam-seating",
    title: "A".repeat(SCHEMA_LIMITS.titleMax + 1),
  });
  assert.equal(tooLongTitle.valid, false);
  if (!tooLongTitle.valid) {
    assert.ok(tooLongTitle.fieldErrors.title);
  }

  const tooLongDesc = validateFormValues(createWorkspaceRequestSchema, {
    workflowKind: "exam-seating",
    title: "Valid Title",
    description: "D".repeat(SCHEMA_LIMITS.descriptionMax + 1),
  });
  assert.equal(tooLongDesc.valid, false);
  if (!tooLongDesc.valid) {
    assert.ok(tooLongDesc.fieldErrors.description);
  }
});

test("validateSingleField returns targeted inline error without hiding other fields", () => {
  const err = validateSingleField(
    createWorkspaceRequestSchema,
    { workflowKind: "teacher-schedule", title: "   " },
    "title"
  );
  assert.ok(err);

  const ok = validateSingleField(
    createWorkspaceRequestSchema,
    { workflowKind: "teacher-schedule", title: "Faculty Fall Schedule" },
    "title"
  );
  assert.equal(ok, undefined);
});
