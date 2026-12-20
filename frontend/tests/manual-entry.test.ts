import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  buildExamSeatsForDimensions,
  createClientUuid,
  createEmptyWorkflowInput,
  validateCourseEntity,
  validateExamCandidateEntity,
  validateExamRoomEntity,
  validateFacultyEntity,
  validateFullWorkflowInput,
  validateRoomEntity,
  validateStudentEntity,
  validateTeachingRequirementEntity,
  validateTimeSlotEntity,
} from "../src/lib/manual-entry.ts";
import { LocalDemoPersistenceAdapter } from "../src/server/adapters/persistence.local.ts";
import { createServerServices } from "../src/server/services/index.ts";

test("CP-43 validates and assembles complete manual datasets across all 4 workflows", async () => {
  // 1. Course Planner
  const cpRoomId = createClientUuid();
  const cpSlotId = createClientUuid();
  const cpCourse = validateCourseEntity({
    id: createClientUuid(),
    code: "CS101",
    title: "Algorithms",
    credits: 4,
    departmentCode: "CSE",
    category: "CORE",
    expectedEnrollment: 60,
    requiredCapabilities: [],
  });
  const cpRoom = validateRoomEntity({
    id: cpRoomId,
    code: "LH-101",
    name: "Main Hall",
    capacity: 80,
    capabilities: ["projector"],
  });
  const cpSlot = validateTimeSlotEntity({
    id: cpSlotId,
    code: "MON-09",
    day: "MON",
    startTime: "09:00",
    endTime: "10:00",
    label: "Mon 09:00–10:00",
  });
  assert.equal(cpCourse.ok && cpRoom.ok && cpSlot.ok, true);

  const cpBase = createEmptyWorkflowInput("course-planner");
  if (cpBase.workflowKind !== "course-planner") throw new Error("unexpected");
  const cpFull = validateFullWorkflowInput({
    ...cpBase,
    courses: [cpCourse.data!],
    rooms: [cpRoom.data!],
    timeSlots: [cpSlot.data!],
  });
  assert.equal(cpFull.ok, true);

  // 2. Student Arrangement
  const stStudent = validateStudentEntity({
    id: createClientUuid(),
    studentNumber: "STU-001",
    displayName: "Student Alpha",
    cohort: "BTech-2026",
    departmentCode: "CSE",
    verifiedSkills: ["typescript"],
  });
  assert.equal(stStudent.ok, true);
  const stBase = createEmptyWorkflowInput("student-arrangement");
  if (stBase.workflowKind !== "student-arrangement") throw new Error("unexpected");
  assert.equal(validateFullWorkflowInput({ ...stBase, students: [stStudent.data!] }).ok, true);

  // 3. Exam Seating
  const exRoomId = createClientUuid();
  const exCand = validateExamCandidateEntity({
    id: createClientUuid(),
    candidateNumber: "EX-101",
    displayName: "Candidate One",
    cohort: "CSE-A",
    courseCode: "CS201",
  });
  const exRoom = validateExamRoomEntity({
    id: exRoomId,
    code: "EXAM-A",
    name: "Hall A",
    rows: 2,
    columns: 2,
    seats: buildExamSeatsForDimensions(exRoomId, 2, 2),
  });
  assert.equal(exCand.ok && exRoom.ok, true);
  const exBase = createEmptyWorkflowInput("exam-seating");
  if (exBase.workflowKind !== "exam-seating") throw new Error("unexpected");
  assert.equal(
    validateFullWorkflowInput({
      ...exBase,
      candidates: [exCand.data!],
      rooms: [exRoom.data!],
    }).ok,
    true
  );

  // 4. Teacher Schedule + persistence via saveDraft
  const facId = createClientUuid();
  const fac = validateFacultyEntity({
    id: facId,
    facultyCode: "FAC-101",
    displayName: "Instructor One",
    departmentCode: "CSE",
    minWeeklyHours: 4,
    maxWeeklyHours: 16,
    maxConsecutiveHours: 3,
    availableWindows: [],
  });
  const req = validateTeachingRequirementEntity({
    id: createClientUuid(),
    courseCode: "CS301",
    classGroup: "CSE-3A",
    facultyId: facId,
    sessionsPerWeek: 3,
    requiredCapabilities: [],
    classSize: 55,
  });
  assert.equal(fac.ok && req.ok, true);
  const tsBase = createEmptyWorkflowInput("teacher-schedule");
  if (tsBase.workflowKind !== "teacher-schedule") throw new Error("unexpected");
  const tsFull = validateFullWorkflowInput({
    ...tsBase,
    faculty: [fac.data!],
    requirements: [req.data!],
    rooms: [cpRoom.data!],
    timeSlots: [cpSlot.data!],
  });
  assert.equal(tsFull.ok, true);

  const adapter = new LocalDemoPersistenceAdapter();
  const services = createServerServices({ adapter });
  const ctx = {
    principal: { isAuthenticated: false, isDemoMode: true },
    requestId: "test-cp43",
  };
  const created = await services.workspaces.createWorkspace(ctx, {
    workflowKind: "teacher-schedule",
    title: "Manual Teacher Plan",
    loadDemoSeed: false,
  });
  const saved = await services.workspaces.saveDraft(ctx, created.workspace.id, {
    expectedVersion: created.workspace.currentVersion,
    reason: "manual_save",
    inputPayload: tsFull.data!,
    changeSummary: "Saved manual dataset",
  });
  assert.equal(
    saved.currentVersionSnapshot?.inputDataset?.payload.workflowKind,
    "teacher-schedule"
  );
});

test("CP-43 rejects invalid manual entities and incomplete datasets with clear errors", () => {
  const badSlot = validateTimeSlotEntity({
    id: createClientUuid(),
    code: "BAD",
    day: "MON",
    startTime: "11:00",
    endTime: "10:00",
    label: "Invalid",
  });
  assert.equal(badSlot.ok, false);
  assert.ok(badSlot.fieldErrors.endTime);

  const excludedNoReason = validateStudentEntity({
    id: createClientUuid(),
    studentNumber: "STU-99",
    displayName: "Excluded",
    cohort: "2026",
    departmentCode: "CSE",
    verifiedSkills: [],
    isExcluded: true,
  });
  assert.equal(excludedNoReason.ok, false);
  assert.ok(excludedNoReason.fieldErrors.exclusionReason);

  const emptyCp = validateFullWorkflowInput(createEmptyWorkflowInput("course-planner"));
  assert.equal(emptyCp.ok, false);
  assert.match(emptyCp.formError ?? "", /at least 1 course/i);
});

test("CP-43 manual entry UI and helpers remain decoupled from server modules", () => {
  const libSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src", "lib", "manual-entry.ts"),
    "utf8"
  );
  assert.equal(libSrc.includes("@/server"), false);

  const manualDir = path.resolve(process.cwd(), "src", "components", "manual");
  for (const fileName of fs.readdirSync(manualDir)) {
    const src = fs.readFileSync(path.join(manualDir, fileName), "utf8");
    assert.equal(src.includes("@/server"), false, `${fileName} must not import @/server`);
    assert.equal(src.includes("env.server"), false, `${fileName} must not import env.server`);
  }
});
