import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  applyColumnMapping,
  autoMapHeaders,
  buildMappedRowValues,
  evaluateMappedPreview,
  generateCsvTemplate,
  parseCsvText,
  ROW_STRUCTURE_ERROR_KEY,
  serializeMappedCsv,
  WORKFLOW_CSV_SPECS,
} from "../src/lib/csv-mapping.ts";
import { WORKFLOW_KINDS } from "../src/types/index.ts";

test("CP-41 generates downloadable CSV templates for all 4 workflows that parse cleanly", () => {
  for (const workflowKind of WORKFLOW_KINDS) {
    const template = generateCsvTemplate(workflowKind);
    assert.equal(template.mimeType, "text/csv");
    assert.ok(template.fileName.endsWith(".csv"));

    const parsed = parseCsvText(template.content);
    assert.equal(parsed.parseError, undefined);
    assert.equal(parsed.rows.length, WORKFLOW_CSV_SPECS[workflowKind].sampleRows.length);

    const mapping = autoMapHeaders(workflowKind, parsed.headers);
    const mappedRows = buildMappedRowValues(workflowKind, parsed.headers, parsed.rows, mapping);
    const preview = evaluateMappedPreview(workflowKind, mappedRows, mapping);

    assert.equal(preview.missingRequiredFields.length, 0);
    assert.equal(preview.errorCount, 0);
    assert.equal(preview.duplicateCount, 0);
    assert.equal(preview.isReadyToImport, true);
  }
});

test("CP-41 maps unfamiliar headers, catches missing columns, duplicates, and row errors before import", () => {
  const messyCsv = [
    "Course Code,Course Name,Credit Hours,Dept",
    "CS101,Algorithms,4,CSE",
    "CS101,Algorithms Duplicate,4,CSE",
    "CS205,Invalid Credit Course,30,CSE",
  ].join("\n");

  const parsed = parseCsvText(messyCsv);
  assert.equal(parsed.parseError, undefined);

  const autoMapped = autoMapHeaders("course-planner", parsed.headers);
  assert.equal(autoMapped.code, "Course Code");
  assert.equal(autoMapped.title, "Course Name");
  assert.equal(autoMapped.credits, "Credit Hours");

  const rowValues = buildMappedRowValues("course-planner", parsed.headers, parsed.rows, autoMapped);
  const beforeFix = evaluateMappedPreview("course-planner", rowValues, autoMapped);
  assert.equal(beforeFix.isReadyToImport, false);
  assert.equal(beforeFix.duplicateCount, 2);
  assert.equal(beforeFix.errorCount, 1);

  // Simulate removing duplicate row 2 and correcting credits on row 3
  const correctedValues = [rowValues[0]!, { ...rowValues[2]!, credits: "3" }];
  const afterFix = evaluateMappedPreview("course-planner", correctedValues, autoMapped);
  assert.equal(afterFix.isReadyToImport, true);
  assert.equal(afterFix.validCount, 2);
  assert.equal(afterFix.errorCount, 0);
  assert.equal(afterFix.duplicateCount, 0);

  const canonicalCsv = serializeMappedCsv("course-planner", afterFix.rows);
  assert.match(canonicalCsv, /^code,title,credits,department_code,category,expected_enrollment/);
  assert.match(canonicalCsv, /CS205,Invalid Credit Course,3,CSE/);

  // Missing required mapping check
  const missingPreview = evaluateMappedPreview("course-planner", correctedValues, {
    ...autoMapped,
    title: "",
  });
  assert.deepEqual(missingPreview.missingRequiredFields, ["title"]);
  assert.equal(missingPreview.isReadyToImport, false);
});

test("CP-41 required fields are derived from merged Zod schemas for all 4 workflows", () => {
  const expectedRequired: Record<string, string[]> = {
    "course-planner": ["code", "title", "credits"],
    "student-arrangement": ["student_number", "display_name"],
    "exam-seating": ["candidate_number", "course_code"],
    "teacher-schedule": ["faculty_code", "display_name"],
  };

  for (const workflowKind of WORKFLOW_KINDS) {
    const requiredKeys = WORKFLOW_CSV_SPECS[workflowKind].fields
      .filter((field) => field.required)
      .map((field) => field.key);
    assert.deepEqual(requiredKeys, expectedRequired[workflowKind]);
  }
});

test("CP-41 maps unfamiliar headers for all 4 workflows and flags missing required columns", () => {
  const alternateCsvByWorkflow: Record<string, string> = {
    "course-planner": "Course Code,Course Name,Credit Hours,Dept\nCS101,Algorithms,4,CSE",
    "student-arrangement": "Roll No,Student Name,Batch,Dept\nSTU-01,Student Alpha,BTech-2026,CSE",
    "exam-seating":
      "Hall Ticket,Subject Code,Candidate Name,Batch\nEX-101,CS201,Candidate One,CSE-A",
    "teacher-schedule":
      "Instructor ID,Faculty Name,Dept,Min Hours,Max Hours\nFAC-101,Instructor One,CSE,6,16",
  };

  for (const workflowKind of WORKFLOW_KINDS) {
    const parsed = parseCsvText(alternateCsvByWorkflow[workflowKind]!);
    assert.equal(parsed.parseError, undefined);
    const mapping = autoMapHeaders(workflowKind, parsed.headers);
    const rows = buildMappedRowValues(workflowKind, parsed.headers, parsed.rows, mapping);
    const preview = evaluateMappedPreview(workflowKind, rows, mapping);
    assert.equal(preview.missingRequiredFields.length, 0, workflowKind);
    assert.equal(preview.isReadyToImport, true, workflowKind);
  }

  const missing = "Roll No,Batch\nSTU-01,BTech-2026";
  const parsedMissing = parseCsvText(missing);
  const mappingMissing = autoMapHeaders("student-arrangement", parsedMissing.headers);
  const rowsMissing = buildMappedRowValues(
    "student-arrangement",
    parsedMissing.headers,
    parsedMissing.rows,
    mappingMissing
  );
  const previewMissing = evaluateMappedPreview("student-arrangement", rowsMissing, mappingMissing);
  assert.deepEqual(previewMissing.missingRequiredFields, ["display_name"]);
  assert.equal(previewMissing.isReadyToImport, false);
});

test("CP-41 column mapping stays 1:1 and surfaces structural, schema, and format errors", () => {
  // Assigning the same source column to another field clears the previous owner.
  const mapping = applyColumnMapping(
    "course-planner",
    { code: "Subject", title: "Course Name", credits: "" },
    "credits",
    "Subject"
  );
  assert.equal(mapping.credits, "Subject");
  assert.equal(mapping.code, "");

  // Row width mismatch is surfaced instead of silently dropping cells.
  const shapeCsv = "Code,Title,Credits\nCS101,Algorithms\nCS102,Compilers,4,EXTRA";
  const shapeParsed = parseCsvText(shapeCsv);
  assert.equal(shapeParsed.parseError, undefined);
  const shapeMapping = autoMapHeaders("course-planner", shapeParsed.headers);
  const shapeRows = buildMappedRowValues(
    "course-planner",
    shapeParsed.headers,
    shapeParsed.rows,
    shapeMapping
  );
  assert.ok(shapeRows[0]?.[ROW_STRUCTURE_ERROR_KEY]);
  const shapePreview = evaluateMappedPreview("course-planner", shapeRows, shapeMapping);
  assert.equal(shapePreview.errorCount, 2);
  assert.equal(shapePreview.isReadyToImport, false);
  const serialized = serializeMappedCsv("course-planner", shapePreview.rows);
  assert.equal(serialized.includes(ROW_STRUCTURE_ERROR_KEY), false);

  // Cross-field schema refinement errors are mapped back to CSV field keys.
  const facultyMapping = { faculty_code: "ID", display_name: "Name" };
  const facultyRows = [
    {
      faculty_code: "FAC-1",
      display_name: "Instructor",
      min_weekly_hours: "18",
      max_weekly_hours: "10",
      max_consecutive_hours: "3",
    },
  ];
  const facultyPreview = evaluateMappedPreview("teacher-schedule", facultyRows, facultyMapping);
  assert.equal(facultyPreview.errorCount, 1);
  assert.ok(facultyPreview.rows[0]?.errors.max_weekly_hours);

  // Invalid enum / boolean values fail schema validation explicitly.
  const examMapping = { candidate_number: "Ticket", course_code: "Paper" };
  const examPreview = evaluateMappedPreview(
    "exam-seating",
    [{ candidate_number: "EX-1", course_code: "CS201", requires_accessible_seat: "maybe" }],
    examMapping
  );
  assert.equal(examPreview.errorCount, 1);
  assert.ok(examPreview.rows[0]?.errors.requires_accessible_seat);
});

test("CP-41 preview tokenizer handles quotes, BOM/CRLF, and rejects malformed or duplicate headers", () => {
  const quoted = parseCsvText(
    '\uFEFFCode,Title,Credits\r\nCS101,"Algorithms, Part I","4"\r\nCS102,"Quote ""Test""",3\r\n'
  );
  assert.equal(quoted.parseError, undefined);
  assert.deepEqual(quoted.headers, ["Code", "Title", "Credits"]);
  assert.equal(quoted.rows[0]?.[1], "Algorithms, Part I");
  assert.equal(quoted.rows[1]?.[1], 'Quote "Test"');

  assert.match(parseCsvText("OnlyHeader").parseError ?? "", /at least one data row/i);
  assert.match(parseCsvText('Code,Title\nCS101,"unterminated').parseError ?? "", /unterminated/i);
  assert.match(parseCsvText("Code,Title\nCS101\u0000bad,4").parseError ?? "", /binary/i);
  assert.match(
    parseCsvText("Code,code,Title\nCS101,CS101,Algorithms").parseError ?? "",
    /duplicate column names/i
  );
  assert.match(parseCsvText("Code,,Title\nCS101,x,Algorithms").parseError ?? "", /empty column/i);

  // Serialized mapped CSV escapes commas/quotes and round-trips through the tokenizer.
  const preview = evaluateMappedPreview(
    "course-planner",
    [
      {
        code: "CS101",
        title: 'Algorithms, "Part I"',
        credits: "4",
      },
    ],
    { code: "Code", title: "Title", credits: "Credits" }
  );
  const serialized = serializeMappedCsv("course-planner", preview.rows);
  const reparsed = parseCsvText(serialized);
  assert.equal(reparsed.parseError, undefined);
  assert.equal(reparsed.rows[0]?.[1], 'Algorithms, "Part I"');
});

test("CP-41 CsvImportMapper and csv-mapping remain decoupled from server modules", () => {
  const libSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src", "lib", "csv-mapping.ts"),
    "utf8"
  );
  const uiSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src", "components", "imports", "CsvImportMapper.tsx"),
    "utf8"
  );
  assert.equal(libSrc.includes("@/server"), false);
  assert.equal(uiSrc.includes("@/server"), false);
  assert.equal(uiSrc.includes("env.server"), false);
});
