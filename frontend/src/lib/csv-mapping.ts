/**
 * CP-41 CSV template, column-mapping and pre-import preview helpers.
 *
 * Preview tokenization here is a lightweight browser-side adapter that lets users
 * map unfamiliar headers before committing. It is NOT the authoritative CP-42
 * backend parser/normalizer: final imports are serialized into the canonical
 * workflow header contract and re-validated by the CP-34 server import endpoint.
 *
 * Required fields are derived from the merged Zod schemas in `src/schemas`
 * (a field is required when its schema property rejects `undefined` and the CSV
 * adapter does not provide an explicit default for it).
 */

import {
  courseCatalogItemSchema,
  examCandidateSchema,
  facultyMemberSchema,
  SCHEMA_LIMITS,
  studentRosterEntrySchema,
} from "../schemas/index.ts";
import type { WorkflowKind } from "../types/index.ts";

export interface CsvFieldSpec {
  key: string;
  label: string;
  required: boolean;
  isPrimaryKey?: boolean;
  description: string;
  aliases: readonly string[];
  example: string;
  defaultValue?: string;
}

export interface WorkflowCsvSpec {
  workflowKind: WorkflowKind;
  entityLabel: string;
  fileName: string;
  primaryKeyField: string;
  fields: readonly CsvFieldSpec[];
  sampleRows: readonly Record<string, string>[];
}

export interface ParsedCsvDocument {
  headers: readonly string[];
  rows: readonly string[][];
  parseError?: string;
}

export interface CsvPreviewRow {
  rowIndex: number;
  rowNumber: number;
  values: Record<string, string>;
  errors: Record<string, string>;
  structuralError?: string;
  isDuplicate: boolean;
  duplicateReason?: string;
}

export interface CsvMappedPreviewResult {
  missingRequiredFields: readonly string[];
  rows: readonly CsvPreviewRow[];
  validCount: number;
  errorCount: number;
  duplicateCount: number;
  isReadyToImport: boolean;
}

/** Reserved key used to carry row-shape errors through the mapped value record. */
export const ROW_STRUCTURE_ERROR_KEY = "__row_structure_error";

const SYNTHETIC_VALIDATION_UUID = "00000000-0000-4000-8000-000000000999";

interface CsvFieldDefinition {
  key: string;
  schemaKey: string;
  label: string;
  isPrimaryKey?: boolean;
  description: string;
  aliases: readonly string[];
  example: string;
  defaultValue?: string;
}

interface WorkflowCsvSpecInput {
  workflowKind: WorkflowKind;
  entityLabel: string;
  fileName: string;
  primaryKeyField: string;
  fields: readonly CsvFieldDefinition[];
  sampleRows: readonly Record<string, string>[];
}

const WORKFLOW_ROW_SCHEMAS = {
  "course-planner": courseCatalogItemSchema,
  "student-arrangement": studentRosterEntrySchema,
  "exam-seating": examCandidateSchema,
  "teacher-schedule": facultyMemberSchema,
} as const;

type SchemaShape = Record<string, { safeParse: (input: unknown) => { success: boolean } }>;

function schemaPropertyAcceptsUndefined(workflowKind: WorkflowKind, schemaKey: string): boolean {
  const shape = WORKFLOW_ROW_SCHEMAS[workflowKind].shape as unknown as SchemaShape;
  const propertySchema = shape[schemaKey];
  if (!propertySchema) {
    return true;
  }
  return propertySchema.safeParse(undefined).success;
}

function buildWorkflowCsvSpec(input: WorkflowCsvSpecInput): WorkflowCsvSpec {
  const fields: CsvFieldSpec[] = input.fields.map((definition) => {
    const schemaRequiresValue = !schemaPropertyAcceptsUndefined(
      input.workflowKind,
      definition.schemaKey
    );
    const required = schemaRequiresValue && definition.defaultValue === undefined;
    const spec: CsvFieldSpec = {
      key: definition.key,
      label: definition.label,
      required,
      description: definition.description,
      aliases: definition.aliases,
      example: definition.example,
    };
    if (definition.isPrimaryKey) {
      spec.isPrimaryKey = true;
    }
    if (definition.defaultValue !== undefined) {
      spec.defaultValue = definition.defaultValue;
    }
    return spec;
  });

  return {
    workflowKind: input.workflowKind,
    entityLabel: input.entityLabel,
    fileName: input.fileName,
    primaryKeyField: input.primaryKeyField,
    fields,
    sampleRows: input.sampleRows,
  };
}

export const WORKFLOW_CSV_SPECS: Record<WorkflowKind, WorkflowCsvSpec> = {
  "course-planner": buildWorkflowCsvSpec({
    workflowKind: "course-planner",
    entityLabel: "Courses",
    fileName: "zeroform-course-planner-template.csv",
    primaryKeyField: "code",
    fields: [
      {
        key: "code",
        schemaKey: "code",
        label: "Course Code",
        isPrimaryKey: true,
        description: "Unique course code (e.g. CS101)",
        aliases: ["code", "course_code", "course", "subject_code", "course_id"],
        example: "CS101",
      },
      {
        key: "title",
        schemaKey: "title",
        label: "Course Title",
        description: "Full course title",
        aliases: ["title", "course_title", "course_name", "name", "subject_name"],
        example: "Data Structures & Algorithms",
      },
      {
        key: "credits",
        schemaKey: "credits",
        label: "Credits",
        description: "Numeric credit value (0–24)",
        aliases: ["credits", "credit", "credit_hours", "units"],
        example: "4",
      },
      {
        key: "department_code",
        schemaKey: "departmentCode",
        label: "Department Code",
        description: "Owning department code",
        aliases: ["department_code", "department", "dept", "dept_code"],
        example: "CSE",
        defaultValue: "GEN",
      },
      {
        key: "category",
        schemaKey: "category",
        label: "Category",
        description: "CORE, ELECTIVE, LAB, ABILITY, or SKILL",
        aliases: ["category", "course_category", "type", "kind"],
        example: "CORE",
        defaultValue: "CORE",
      },
      {
        key: "expected_enrollment",
        schemaKey: "expectedEnrollment",
        label: "Expected Enrollment",
        description: "Projected student count (integer)",
        aliases: ["expected_enrollment", "enrollment", "students", "capacity"],
        example: "60",
        defaultValue: "40",
      },
    ],
    sampleRows: [
      {
        code: "CS101",
        title: "Programming Fundamentals",
        credits: "4",
        department_code: "CSE",
        category: "CORE",
        expected_enrollment: "65",
      },
      {
        code: "CS204",
        title: "Operating Systems Lab",
        credits: "2",
        department_code: "CSE",
        category: "LAB",
        expected_enrollment: "32",
      },
      {
        code: "HS102",
        title: "Engineering Ethics",
        credits: "3",
        department_code: "HSS",
        category: "ABILITY",
        expected_enrollment: "80",
      },
    ],
  }),
  "student-arrangement": buildWorkflowCsvSpec({
    workflowKind: "student-arrangement",
    entityLabel: "Students",
    fileName: "zeroform-student-arrangement-template.csv",
    primaryKeyField: "student_number",
    fields: [
      {
        key: "student_number",
        schemaKey: "studentNumber",
        label: "Student Number",
        isPrimaryKey: true,
        description: "Unique student roll/registration number",
        aliases: ["student_number", "roll_no", "roll_number", "student_id", "reg_no"],
        example: "STU-2026-001",
      },
      {
        key: "display_name",
        schemaKey: "displayName",
        label: "Student Name",
        description: "Synthetic display name",
        aliases: ["display_name", "name", "student_name", "full_name"],
        example: "Student Alpha",
      },
      {
        key: "cohort",
        schemaKey: "cohort",
        label: "Cohort",
        description: "Batch or cohort label",
        aliases: ["cohort", "batch", "year", "section"],
        example: "BTech-2026",
        defaultValue: "Default-Cohort",
      },
      {
        key: "department_code",
        schemaKey: "departmentCode",
        label: "Department Code",
        description: "Academic department code",
        aliases: ["department_code", "department", "dept", "branch"],
        example: "CSE",
        defaultValue: "GEN",
      },
      {
        key: "verified_skills",
        schemaKey: "verifiedSkills",
        label: "Verified Skills",
        description: "Semicolon or pipe-separated verified skills",
        aliases: ["verified_skills", "skills", "skill_set", "tags"],
        example: "typescript|react",
        defaultValue: "",
      },
    ],
    sampleRows: [
      {
        student_number: "STU-2026-001",
        display_name: "Student Alpha",
        cohort: "BTech-2026",
        department_code: "CSE",
        verified_skills: "typescript|react",
      },
      {
        student_number: "STU-2026-002",
        display_name: "Student Beta",
        cohort: "BTech-2026",
        department_code: "ECE",
        verified_skills: "python|ml",
      },
      {
        student_number: "STU-2026-003",
        display_name: "Student Gamma",
        cohort: "BTech-2026",
        department_code: "ME",
        verified_skills: "cad|testing",
      },
    ],
  }),
  "exam-seating": buildWorkflowCsvSpec({
    workflowKind: "exam-seating",
    entityLabel: "Exam Candidates",
    fileName: "zeroform-exam-seating-template.csv",
    primaryKeyField: "candidate_number",
    fields: [
      {
        key: "candidate_number",
        schemaKey: "candidateNumber",
        label: "Candidate Number",
        isPrimaryKey: true,
        description: "Unique candidate/hall-ticket ID",
        aliases: ["candidate_number", "hall_ticket", "roll_no", "candidate_id", "seat_roll"],
        example: "EX-2026-101",
      },
      {
        key: "course_code",
        schemaKey: "courseCode",
        label: "Course Code",
        description: "Exam paper / course code",
        aliases: ["course_code", "subject_code", "exam_code", "paper_code", "course"],
        example: "CS201",
      },
      {
        key: "display_name",
        schemaKey: "displayName",
        label: "Candidate Name",
        description: "Synthetic candidate name (defaults to candidate number)",
        aliases: ["display_name", "name", "candidate_name", "student_name"],
        example: "Candidate One",
        defaultValue: "",
      },
      {
        key: "cohort",
        schemaKey: "cohort",
        label: "Cohort",
        description: "Cohort used for alternation rules",
        aliases: ["cohort", "batch", "program", "branch"],
        example: "CSE-A",
        defaultValue: "General",
      },
      {
        key: "requires_accessible_seat",
        schemaKey: "requiresAccessibleSeat",
        label: "Accessible Seat",
        description: "true or false",
        aliases: ["requires_accessible_seat", "accessible", "accessibility", "pwd"],
        example: "false",
      },
    ],
    sampleRows: [
      {
        candidate_number: "EX-2026-101",
        course_code: "CS201",
        display_name: "Candidate One",
        cohort: "CSE-A",
        requires_accessible_seat: "false",
      },
      {
        candidate_number: "EX-2026-102",
        course_code: "EC204",
        display_name: "Candidate Two",
        cohort: "ECE-B",
        requires_accessible_seat: "true",
      },
      {
        candidate_number: "EX-2026-103",
        course_code: "CS201",
        display_name: "Candidate Three",
        cohort: "CSE-A",
        requires_accessible_seat: "false",
      },
    ],
  }),
  "teacher-schedule": buildWorkflowCsvSpec({
    workflowKind: "teacher-schedule",
    entityLabel: "Faculty",
    fileName: "zeroform-teacher-schedule-template.csv",
    primaryKeyField: "faculty_code",
    fields: [
      {
        key: "faculty_code",
        schemaKey: "facultyCode",
        label: "Faculty Code",
        isPrimaryKey: true,
        description: "Unique instructor identifier",
        aliases: ["faculty_code", "instructor_id", "teacher_id", "emp_id", "code"],
        example: "FAC-101",
      },
      {
        key: "display_name",
        schemaKey: "displayName",
        label: "Instructor Name",
        description: "Synthetic instructor display name",
        aliases: ["display_name", "name", "faculty_name", "teacher_name", "instructor"],
        example: "Instructor One",
      },
      {
        key: "department_code",
        schemaKey: "departmentCode",
        label: "Department Code",
        description: "Home department code",
        aliases: ["department_code", "department", "dept", "school"],
        example: "CSE",
        defaultValue: "GEN",
      },
      {
        key: "min_weekly_hours",
        schemaKey: "minWeeklyHours",
        label: "Min Weekly Hours",
        description: "Minimum weekly hours (0–60)",
        aliases: ["min_weekly_hours", "min_hours", "min_load"],
        example: "6",
        defaultValue: "4",
      },
      {
        key: "max_weekly_hours",
        schemaKey: "maxWeeklyHours",
        label: "Max Weekly Hours",
        description: "Maximum weekly hours (0–60)",
        aliases: ["max_weekly_hours", "max_hours", "max_load"],
        example: "16",
        defaultValue: "16",
      },
      {
        key: "max_consecutive_hours",
        schemaKey: "maxConsecutiveHours",
        label: "Max Consecutive Hours",
        description: "Max back-to-back hours (1–12)",
        aliases: ["max_consecutive_hours", "max_consecutive", "consecutive_limit"],
        example: "3",
        defaultValue: "3",
      },
    ],
    sampleRows: [
      {
        faculty_code: "FAC-101",
        display_name: "Instructor One",
        department_code: "CSE",
        min_weekly_hours: "6",
        max_weekly_hours: "16",
        max_consecutive_hours: "3",
      },
      {
        faculty_code: "FAC-102",
        display_name: "Instructor Two",
        department_code: "ECE",
        min_weekly_hours: "4",
        max_weekly_hours: "14",
        max_consecutive_hours: "2",
      },
      {
        faculty_code: "FAC-103",
        display_name: "Instructor Three",
        department_code: "ME",
        min_weekly_hours: "6",
        max_weekly_hours: "18",
        max_consecutive_hours: "3",
      },
    ],
  }),
};

function getFieldSpec(workflowKind: WorkflowKind, fieldKey: string): CsvFieldSpec | undefined {
  return WORKFLOW_CSV_SPECS[workflowKind].fields.find((field) => field.key === fieldKey);
}

export function normalizeHeaderToken(header: string): string {
  return header
    .trim()
    .replace(/^\uFEFF/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function escapeCsvCell(value: string): string {
  if (value.includes(",") || value.includes('"') || value.includes("\n") || value.includes("\r")) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function generateCsvTemplate(workflowKind: WorkflowKind): {
  fileName: string;
  mimeType: string;
  content: string;
} {
  const spec = WORKFLOW_CSV_SPECS[workflowKind];
  const headers = spec.fields.map((field) => field.key);
  const lines = [
    headers.join(","),
    ...spec.sampleRows.map((row) =>
      headers.map((header) => escapeCsvCell(row[header] ?? "")).join(",")
    ),
  ];

  return {
    fileName: spec.fileName,
    mimeType: "text/csv",
    content: lines.join("\n"),
  };
}

export function parseCsvText(content: string): ParsedCsvDocument {
  if (new TextEncoder().encode(content).length > SCHEMA_LIMITS.maxCsvBytes) {
    return {
      headers: [],
      rows: [],
      parseError: `CSV content exceeds the maximum allowed size of ${SCHEMA_LIMITS.maxCsvBytes} bytes.`,
    };
  }

  if (content.includes("\0")) {
    return {
      headers: [],
      rows: [],
      parseError: "Binary content is not supported. Please provide a UTF-8 CSV file.",
    };
  }

  const parsedRows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;
  let lineNumber = 1;

  for (let i = 0; i < content.length; i += 1) {
    const ch = content[i];
    const next = content[i + 1];

    if (inQuotes) {
      if (ch === '"') {
        if (next === '"') {
          currentCell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === "\n") {
          lineNumber += 1;
        }
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      if (currentCell.length > 0) {
        return {
          headers: [],
          rows: [],
          parseError: `Malformed CSV quote on line ${lineNumber}.`,
        };
      }
      inQuotes = true;
      continue;
    }

    if (ch === ",") {
      currentRow.push(currentCell.trim());
      currentCell = "";
      continue;
    }

    if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && next === "\n") {
        i += 1;
      }
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        parsedRows.push(currentRow);
      }
      currentRow = [];
      currentCell = "";
      lineNumber += 1;
      continue;
    }

    currentCell += ch;
  }

  if (inQuotes) {
    return {
      headers: [],
      rows: [],
      parseError: `Malformed CSV: unterminated quoted field before line ${lineNumber}.`,
    };
  }

  currentRow.push(currentCell.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    parsedRows.push(currentRow);
  }

  if (parsedRows.length < 2) {
    return {
      headers: parsedRows[0] ?? [],
      rows: [],
      parseError: "CSV requires a header row and at least one data row.",
    };
  }

  const headers = parsedRows[0] ?? [];
  if (headers.some((header) => header.trim().length === 0)) {
    return {
      headers,
      rows: [],
      parseError: "CSV header row contains an empty column name.",
    };
  }

  const normalizedHeaders = headers.map(normalizeHeaderToken);
  if (normalizedHeaders.some((token) => token.length === 0)) {
    return {
      headers,
      rows: [],
      parseError: "CSV header row contains an empty column name.",
    };
  }
  if (new Set(normalizedHeaders).size !== normalizedHeaders.length) {
    return {
      headers,
      rows: [],
      parseError:
        "CSV header row contains duplicate column names (column names are compared case-insensitively).",
    };
  }

  const dataRows = parsedRows.slice(1);
  if (dataRows.length > SCHEMA_LIMITS.maxImportRows) {
    return {
      headers,
      rows: [],
      parseError: `CSV row count (${dataRows.length}) exceeds the limit of ${SCHEMA_LIMITS.maxImportRows} rows.`,
    };
  }

  return {
    headers,
    rows: dataRows,
  };
}

export function autoMapHeaders(
  workflowKind: WorkflowKind,
  sourceHeaders: readonly string[]
): Record<string, string> {
  const spec = WORKFLOW_CSV_SPECS[workflowKind];
  const mapping: Record<string, string> = {};
  const usedSourceHeaders = new Set<string>();

  for (const field of spec.fields) {
    const match = sourceHeaders.find((source) => {
      if (usedSourceHeaders.has(source)) {
        return false;
      }
      const token = normalizeHeaderToken(source);
      return field.aliases.includes(token);
    });
    mapping[field.key] = match ?? "";
    if (match) {
      usedSourceHeaders.add(match);
    }
  }

  return mapping;
}

/**
 * Assigns a source column to a target field while preserving a 1:1 column map.
 * If the source column was already mapped to another field, that field is unmapped
 * instead of silently reading the same column twice.
 */
export function applyColumnMapping(
  workflowKind: WorkflowKind,
  currentMapping: Record<string, string>,
  fieldKey: string,
  sourceHeader: string
): Record<string, string> {
  const spec = WORKFLOW_CSV_SPECS[workflowKind];
  const nextMapping: Record<string, string> = { ...currentMapping, [fieldKey]: sourceHeader };
  if (sourceHeader) {
    for (const field of spec.fields) {
      if (field.key !== fieldKey && nextMapping[field.key] === sourceHeader) {
        nextMapping[field.key] = "";
      }
    }
  }
  return nextMapping;
}

function parseBooleanInput(raw: string | undefined): boolean | undefined {
  if (!raw || raw.trim() === "") {
    return undefined;
  }
  const normalized = raw.trim().toLowerCase();
  if (["true", "1", "yes", "y"].includes(normalized)) {
    return true;
  }
  if (["false", "0", "no", "n"].includes(normalized)) {
    return false;
  }
  return undefined;
}

function resolveFieldValue(
  workflowKind: WorkflowKind,
  values: Record<string, string>,
  fieldKey: string
): string {
  const trimmed = values[fieldKey]?.trim() ?? "";
  if (trimmed !== "") {
    return trimmed;
  }
  return getFieldSpec(workflowKind, fieldKey)?.defaultValue ?? "";
}

function schemaPathToCsvFieldKey(workflowKind: WorkflowKind, path: PropertyKey | undefined) {
  if (typeof path !== "string") {
    return WORKFLOW_CSV_SPECS[workflowKind].primaryKeyField;
  }
  const snakeCase = path.replace(/[A-Z]/g, (char) => `_${char.toLowerCase()}`);
  if (getFieldSpec(workflowKind, snakeCase)) {
    return snakeCase;
  }
  return snakeCase;
}

function validateMappedRowWithSchema(
  workflowKind: WorkflowKind,
  values: Record<string, string>
): Record<string, string> {
  const spec = WORKFLOW_CSV_SPECS[workflowKind];
  const errors: Record<string, string> = {};

  for (const field of spec.fields) {
    const rawVal = values[field.key] ?? "";
    if (field.required && rawVal.trim() === "") {
      errors[field.key] = `${field.label} is required.`;
    }
  }

  const assignSchemaIssues = (result: {
    success: boolean;
    error?: { issues: ReadonlyArray<{ path: PropertyKey[]; message: string }> };
  }) => {
    if (result.success || !result.error) {
      return;
    }
    for (const issue of result.error.issues) {
      const fieldKey = schemaPathToCsvFieldKey(workflowKind, issue.path[0]);
      if (getFieldSpec(workflowKind, fieldKey) && !errors[fieldKey]) {
        errors[fieldKey] = issue.message;
      }
    }
  };

  if (workflowKind === "course-planner") {
    const rawCredits = values.credits?.trim() ?? "";
    const creditsNum = rawCredits === "" ? Number.NaN : Number(rawCredits);
    if (rawCredits !== "" && !Number.isFinite(creditsNum)) {
      errors.credits = "Credits must be a valid number.";
    }
    const rawEnrollment = resolveFieldValue(workflowKind, values, "expected_enrollment");
    const enrollmentNum = rawEnrollment === "" ? Number.NaN : Number(rawEnrollment);
    if (rawEnrollment !== "" && !Number.isInteger(enrollmentNum)) {
      errors.expected_enrollment = "Expected enrollment must be a whole integer.";
    }

    assignSchemaIssues(
      courseCatalogItemSchema.safeParse({
        id: SYNTHETIC_VALIDATION_UUID,
        code: values.code?.trim() ?? "",
        title: values.title?.trim() ?? "",
        credits: Number.isFinite(creditsNum) ? creditsNum : -1,
        departmentCode: resolveFieldValue(workflowKind, values, "department_code"),
        category: resolveFieldValue(workflowKind, values, "category").toUpperCase(),
        expectedEnrollment: Number.isInteger(enrollmentNum) ? enrollmentNum : -1,
        requiredCapabilities: [],
      })
    );
  } else if (workflowKind === "student-arrangement") {
    const skills = (values.verified_skills ?? "")
      .split(/[|;,]/)
      .map((item) => item.trim())
      .filter(Boolean);

    assignSchemaIssues(
      studentRosterEntrySchema.safeParse({
        id: SYNTHETIC_VALIDATION_UUID,
        studentNumber: values.student_number?.trim() ?? "",
        displayName: values.display_name?.trim() ?? "",
        cohort: resolveFieldValue(workflowKind, values, "cohort"),
        departmentCode: resolveFieldValue(workflowKind, values, "department_code"),
        verifiedSkills: skills,
      })
    );
  } else if (workflowKind === "exam-seating") {
    const accessible = parseBooleanInput(values.requires_accessible_seat);
    if (
      values.requires_accessible_seat &&
      values.requires_accessible_seat.trim() !== "" &&
      accessible === undefined
    ) {
      errors.requires_accessible_seat = "Use true or false.";
    }

    assignSchemaIssues(
      examCandidateSchema.safeParse({
        id: SYNTHETIC_VALIDATION_UUID,
        candidateNumber: values.candidate_number?.trim() ?? "",
        displayName: values.display_name?.trim() || values.candidate_number?.trim() || "Candidate",
        cohort: resolveFieldValue(workflowKind, values, "cohort"),
        courseCode: values.course_code?.trim() ?? "",
        requiresAccessibleSeat: accessible,
      })
    );
  } else {
    const minWeeklyHours = Number(resolveFieldValue(workflowKind, values, "min_weekly_hours"));
    const maxWeeklyHours = Number(resolveFieldValue(workflowKind, values, "max_weekly_hours"));
    const maxConsecutiveHours = Number(
      resolveFieldValue(workflowKind, values, "max_consecutive_hours")
    );

    assignSchemaIssues(
      facultyMemberSchema.safeParse({
        id: SYNTHETIC_VALIDATION_UUID,
        facultyCode: values.faculty_code?.trim() ?? "",
        displayName: values.display_name?.trim() ?? "",
        departmentCode: resolveFieldValue(workflowKind, values, "department_code"),
        minWeeklyHours: Number.isFinite(minWeeklyHours) ? minWeeklyHours : -1,
        maxWeeklyHours: Number.isFinite(maxWeeklyHours) ? maxWeeklyHours : -1,
        maxConsecutiveHours: Number.isInteger(maxConsecutiveHours) ? maxConsecutiveHours : -1,
        availableWindows: [],
      })
    );
  }

  return errors;
}

export function buildMappedRowValues(
  workflowKind: WorkflowKind,
  sourceHeaders: readonly string[],
  rawRows: readonly string[][],
  columnMapping: Record<string, string>
): Record<string, string>[] {
  const spec = WORKFLOW_CSV_SPECS[workflowKind];
  const headerIndexMap = new Map(sourceHeaders.map((header, idx) => [header, idx]));

  return rawRows.map((cells) => {
    const record: Record<string, string> = {};
    for (const field of spec.fields) {
      const mappedSource = columnMapping[field.key];
      const idx = mappedSource ? headerIndexMap.get(mappedSource) : undefined;
      record[field.key] = idx !== undefined ? (cells[idx] ?? "").trim() : "";
    }
    if (cells.length !== sourceHeaders.length) {
      record[ROW_STRUCTURE_ERROR_KEY] =
        `Row has ${cells.length} column(s); expected ${sourceHeaders.length}.`;
    }
    return record;
  });
}

export function evaluateMappedPreview(
  workflowKind: WorkflowKind,
  rowRecords: readonly Record<string, string>[],
  columnMapping: Record<string, string>
): CsvMappedPreviewResult {
  const spec = WORKFLOW_CSV_SPECS[workflowKind];
  const missingRequiredFields = spec.fields
    .filter((field) => field.required && !columnMapping[field.key])
    .map((field) => field.key);

  const keyCounts = new Map<string, number>();
  for (const record of rowRecords) {
    const keyVal = (record[spec.primaryKeyField] ?? "").trim().toUpperCase();
    if (keyVal) {
      keyCounts.set(keyVal, (keyCounts.get(keyVal) ?? 0) + 1);
    }
  }

  const rows: CsvPreviewRow[] = rowRecords.map((values, idx) => {
    const errors = validateMappedRowWithSchema(workflowKind, values);
    const structuralError = values[ROW_STRUCTURE_ERROR_KEY];
    const keyVal = (values[spec.primaryKeyField] ?? "").trim().toUpperCase();
    const isDuplicate = Boolean(keyVal) && (keyCounts.get(keyVal) ?? 0) > 1;
    const row: CsvPreviewRow = {
      rowIndex: idx,
      rowNumber: idx + 2,
      values,
      errors,
      isDuplicate,
    };
    if (structuralError) {
      row.structuralError = structuralError;
    }
    if (isDuplicate) {
      row.duplicateReason = `Duplicate ${spec.primaryKeyField} "${values[spec.primaryKeyField]?.trim()}"`;
    }
    return row;
  });

  const duplicateCount = rows.filter((row) => row.isDuplicate).length;
  const errorCount = rows.filter(
    (row) => row.structuralError !== undefined || Object.keys(row.errors).length > 0
  ).length;
  const validCount = rows.filter(
    (row) =>
      !row.isDuplicate && row.structuralError === undefined && Object.keys(row.errors).length === 0
  ).length;

  return {
    missingRequiredFields,
    rows,
    validCount,
    errorCount,
    duplicateCount,
    isReadyToImport:
      missingRequiredFields.length === 0 &&
      rows.length > 0 &&
      errorCount === 0 &&
      duplicateCount === 0,
  };
}

export function serializeMappedCsv(
  workflowKind: WorkflowKind,
  rows: readonly CsvPreviewRow[]
): string {
  const spec = WORKFLOW_CSV_SPECS[workflowKind];
  const headers = spec.fields.map((field) => field.key);
  const lines = [
    headers.join(","),
    ...rows.map((row) =>
      headers.map((header) => escapeCsvCell(row.values[header] ?? "")).join(",")
    ),
  ];
  return lines.join("\n");
}
