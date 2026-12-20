import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  SCHEMA_LIMITS,
  approveWorkspaceRequestSchema,
  createApiSuccessSchema,
  createWorkspaceRequestSchema,
  csvImportRequestSchema,
  examRoomSchema,
  generateScheduleRequestSchema,
  interpretConstraintRequestSchema,
  moveAssignmentRequestSchema,
  updateWorkspaceRequestSchema,
  validateWithSchema,
  workflowInputPayloadSchema,
  workflowOutputPayloadSchema,
  workspaceSchema,
} from "../src/schemas/index.ts";

const ID_1 = "11111111-1111-4111-8111-111111111111";
const ID_2 = "22222222-2222-4222-8222-222222222222";
const ID_3 = "33333333-3333-4333-8333-333333333333";

test("CP-23 validates all four workflow input and output payloads", () => {
  const validInputs = [
    {
      workflowKind: "course-planner",
      academicTerm: "Fall 2026",
      creditPolicy: { minCredits: 16, maxCredits: 24, allowDecimalCredits: false },
      courses: [
        {
          id: ID_1,
          code: "CS301",
          title: "Algorithms",
          credits: 4,
          departmentCode: "CSE",
          category: "CORE",
          expectedEnrollment: 60,
          requiredCapabilities: ["projector"],
        },
      ],
      rooms: [
        {
          id: ID_2,
          code: "B-204",
          name: "Lecture Hall B-204",
          capacity: 70,
          capabilities: ["projector"],
        },
      ],
      timeSlots: [
        {
          id: ID_3,
          code: "MON-09",
          day: "MON",
          startTime: "09:00",
          endTime: "10:00",
          label: "Mon 09:00-10:00",
        },
      ],
    },
    {
      workflowKind: "student-arrangement",
      cohortLabel: "BTech CSE 2026",
      policy: {
        minSize: 3,
        maxSize: 5,
        allowRemainderTeam: true,
        requiredSkillsPerTeam: ["backend"],
        enableSensitiveBalanceRules: false,
      },
      students: [
        {
          id: ID_1,
          studentNumber: "S-001",
          displayName: "Demo Student",
          cohort: "CSE-A",
          departmentCode: "CSE",
          verifiedSkills: ["backend", "sql"],
        },
      ],
    },
    {
      workflowKind: "exam-seating",
      session: {
        id: ID_1,
        code: "MID-CS",
        title: "Mid Semester Exam",
        examDate: "2026-12-22",
        startTime: "10:00",
        endTime: "12:00",
      },
      policy: {
        enforceCohortAlternation: true,
        enforceCourseSeparation: true,
        minimumSeatGap: 1,
      },
      candidates: [
        {
          id: ID_2,
          candidateNumber: "CAND-001",
          displayName: "Candidate One",
          cohort: "A",
          courseCode: "CS301",
        },
      ],
      rooms: [
        {
          id: ID_3,
          code: "HALL-1",
          name: "Main Exam Hall",
          rows: 2,
          columns: 2,
          seats: [{ id: ID_1, roomId: ID_3, label: "R1C1", row: 1, column: 1, isBlocked: false }],
        },
      ],
    },
    {
      workflowKind: "teacher-schedule",
      academicTerm: "Fall 2026",
      faculty: [
        {
          id: ID_1,
          facultyCode: "FAC-01",
          displayName: "Prof. Demo",
          departmentCode: "CSE",
          minWeeklyHours: 4,
          maxWeeklyHours: 16,
          maxConsecutiveHours: 3,
          availableWindows: [{ day: "MON", slotIds: [ID_3] }],
        },
      ],
      requirements: [
        {
          id: ID_2,
          courseCode: "CS301",
          classGroup: "CSE-3A",
          facultyId: ID_1,
          sessionsPerWeek: 3,
          requiredCapabilities: ["projector"],
          classSize: 60,
        },
      ],
      rooms: [
        {
          id: ID_3,
          code: "B-204",
          name: "Lecture Hall",
          capacity: 70,
          capabilities: ["projector"],
        },
      ],
      timeSlots: [
        {
          id: ID_3,
          code: "MON-09",
          day: "MON",
          startTime: "09:00",
          endTime: "10:00",
          label: "Mon 09:00-10:00",
        },
      ],
    },
  ];

  for (const payload of validInputs) {
    const result = validateWithSchema(workflowInputPayloadSchema, payload);
    assert.equal(result.ok, true, `Expected valid workflow input for ${payload.workflowKind}`);
  }

  const validOutput = validateWithSchema(workflowOutputPayloadSchema, {
    workflowKind: "student-arrangement",
    teams: [
      {
        teamId: ID_1,
        teamLabel: "Pod 1",
        memberStudentIds: [ID_2],
        coveredSkills: ["backend"],
        missingSkills: [],
        isLocked: false,
      },
    ],
    unassignedStudentIds: [],
  });
  assert.equal(validOutput.ok, true);
});

test("CP-23 rejects unknown fields and returns structured validation details", () => {
  const unknownFieldInput = validateWithSchema(createWorkspaceRequestSchema, {
    workflowKind: "course-planner",
    title: "Test Workspace",
    unexpectedAdminFlag: true,
  });

  assert.equal(unknownFieldInput.ok, false);
  if (!unknownFieldInput.ok) {
    assert.equal(unknownFieldInput.code, "VALIDATION_FAILED");
    assert.equal(unknownFieldInput.details.length > 0, true);
  }

  const unknownMoveField = validateWithSchema(moveAssignmentRequestSchema, {
    expectedVersion: 1,
    assignmentId: ID_1,
    destination: { resourceId: ID_2, slotId: null, extra: "nope" },
  });
  assert.equal(unknownMoveField.ok, false);
});

test("CP-23 enforces boundary limits and cross-field refinements", () => {
  // Title exceeding max length
  const longTitle = validateWithSchema(createWorkspaceRequestSchema, {
    workflowKind: "course-planner",
    title: "A".repeat(SCHEMA_LIMITS.titleMax + 1),
  });
  assert.equal(longTitle.ok, false);

  // Decimal credits rejected when allowDecimalCredits is false
  const decimalCreditRejected = validateWithSchema(workflowInputPayloadSchema, {
    workflowKind: "course-planner",
    academicTerm: "Fall 2026",
    creditPolicy: { minCredits: 12, maxCredits: 24, allowDecimalCredits: false },
    courses: [
      {
        id: ID_1,
        code: "CS302",
        title: "Lab",
        credits: 1.5,
        departmentCode: "CSE",
        category: "LAB",
        expectedEnrollment: 30,
        requiredCapabilities: [],
      },
    ],
    rooms: [],
    timeSlots: [],
  });
  assert.equal(decimalCreditRejected.ok, false);

  // Seats exceeding rows * columns
  const invalidRoom = validateWithSchema(examRoomSchema, {
    id: ID_1,
    code: "H1",
    name: "Hall 1",
    rows: 1,
    columns: 1,
    seats: [
      { id: ID_2, roomId: ID_1, label: "S1", row: 1, column: 1, isBlocked: false },
      { id: ID_3, roomId: ID_1, label: "S2", row: 1, column: 1, isBlocked: false },
    ],
  });
  assert.equal(invalidRoom.ok, false);

  // Empty PATCH workspace body rejected
  const emptyUpdate = validateWithSchema(updateWorkspaceRequestSchema, { expectedVersion: 2 });
  assert.equal(emptyUpdate.ok, false);

  // Bounds on CSV import, instruction, generation timeout, and approval
  assert.equal(
    validateWithSchema(csvImportRequestSchema, {
      expectedVersion: 1,
      fileName: "courses.csv",
      mimeType: "application/pdf",
      content: "code,title",
    }).ok,
    false
  );
  assert.equal(
    validateWithSchema(interpretConstraintRequestSchema, {
      expectedVersion: 1,
      instruction: "hi",
    }).ok,
    false
  );
  assert.equal(
    validateWithSchema(generateScheduleRequestSchema, {
      expectedVersion: 1,
      timeoutMs: 999999,
    }).ok,
    false
  );
  assert.equal(
    validateWithSchema(approveWorkspaceRequestSchema, {
      expectedVersion: 0,
      decision: "approved",
      reason: "Looks good",
    }).ok,
    false
  );
});

test("CP-23 validates workspace envelope and API success wrapper", () => {
  const workspace = {
    id: ID_1,
    institutionId: ID_2,
    ownerUserId: ID_3,
    workflowKind: "teacher-schedule",
    title: "CSE Faculty Timetable",
    status: "VALIDATED",
    currentVersion: 3,
    publishedVersion: null,
    isDemo: true,
    createdAt: "2026-12-20T06:00:00.000Z",
    updatedAt: "2026-12-20T06:15:00.000Z",
    archivedAt: null,
  };

  const envelopeSchema = createApiSuccessSchema(workspaceSchema);
  const parsed = validateWithSchema(envelopeSchema, {
    data: workspace,
    meta: { requestId: "req-23", contractVersion: "1.0.0" },
  });
  assert.equal(parsed.ok, true);
});

test("CP-23 src/schemas files contain no unsafe any types or server/UI imports", () => {
  const schemasDir = path.resolve(process.cwd(), "src", "schemas");
  const files = fs.readdirSync(schemasDir).filter((file) => file.endsWith(".ts"));
  assert.equal(files.length >= 4, true);

  for (const file of files) {
    const source = fs.readFileSync(path.join(schemasDir, file), "utf8");
    assert.equal(/\bany\b/.test(source), false, `Found disallowed "any" in src/schemas/${file}`);
    assert.equal(
      /@\/(?:app|components|features|server|lib\/env\.server)/.test(source),
      false,
      `src/schemas/${file} must not import UI or server layers`
    );
  }
});
