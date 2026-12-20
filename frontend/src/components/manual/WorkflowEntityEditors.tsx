"use client";

import { useState } from "react";
import { Badge, Button, FormSummaryAlert, Input, Select } from "@/components/ui";
import {
  buildExamSeatsForDimensions,
  createClientUuid,
  validateCourseEntity,
  validateExamCandidateEntity,
  validateExamRoomEntity,
  validateFacultyEntity,
  validateStudentEntity,
  validateTeachingRequirementEntity,
  type CoursePlannerInputPayload,
  type ExamSeatingInputPayload,
  type StudentArrangementInputPayload,
  type TeacherScheduleInputPayload,
} from "@/lib/manual-entry";
import type {
  CourseCatalogItem,
  CourseCategory,
  ExamCandidate,
  ExamRoom,
  FacultyMember,
  StudentRosterEntry,
  TeachingRequirement,
} from "@/types";
import { SharedRoomsEditor, SharedTimeSlotsEditor } from "./SharedRoomAndSlotEditors";

/* -------------------------------------------------------------------------- */
/* 1. Course Planner Manual Editor                                            */
/* -------------------------------------------------------------------------- */

export function CoursePlannerManualEditor({
  payload,
  onChange,
}: {
  payload: CoursePlannerInputPayload;
  onChange: (next: CoursePlannerInputPayload) => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [credits, setCredits] = useState("4");
  const [departmentCode, setDepartmentCode] = useState("CSE");
  const [category, setCategory] = useState<CourseCategory>("CORE");
  const [expectedEnrollment, setExpectedEnrollment] = useState("60");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);

  function resetForm() {
    setEditingId(null);
    setCode("");
    setTitle("");
    setCredits("4");
    setDepartmentCode("CSE");
    setCategory("CORE");
    setExpectedEnrollment("60");
    setFieldErrors({});
    setFormError(undefined);
  }

  function handleSaveCourse() {
    const candidate: CourseCatalogItem = {
      id: editingId ?? createClientUuid(),
      code: code.trim(),
      title: title.trim(),
      credits: Number(credits),
      departmentCode: departmentCode.trim(),
      category,
      expectedEnrollment: Number(expectedEnrollment),
      requiredCapabilities: [],
    };
    const result = validateCourseEntity(candidate);
    if (!result.ok || !result.data) {
      setFieldErrors(result.fieldErrors);
      setFormError(result.formError);
      return;
    }
    const nextCourses = editingId
      ? payload.courses.map((item) => (item.id === editingId ? result.data! : item))
      : [...payload.courses, result.data];
    onChange({ ...payload, courses: nextCourses });
    resetForm();
  }

  function startEdit(course: CourseCatalogItem) {
    setEditingId(course.id);
    setCode(course.code);
    setTitle(course.title);
    setCredits(String(course.credits));
    setDepartmentCode(course.departmentCode);
    setCategory(course.category);
    setExpectedEnrollment(String(course.expectedEnrollment));
    setFieldErrors({});
    setFormError(undefined);
  }

  return (
    <div className="space-y-6">
      <section className="space-y-3 rounded-xl border border-border-subtle bg-surface p-5">
        <h2 className="text-base font-semibold text-ink">Term & Credit Policy</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <Input
            label="Academic Term"
            value={payload.academicTerm}
            onChange={(e) => onChange({ ...payload, academicTerm: e.target.value })}
          />
          <Input
            label="Min Credits"
            type="number"
            min={0}
            value={String(payload.creditPolicy.minCredits)}
            onChange={(e) =>
              onChange({
                ...payload,
                creditPolicy: { ...payload.creditPolicy, minCredits: Number(e.target.value) },
              })
            }
          />
          <Input
            label="Max Credits"
            type="number"
            min={0}
            value={String(payload.creditPolicy.maxCredits)}
            onChange={(e) =>
              onChange({
                ...payload,
                creditPolicy: { ...payload.creditPolicy, maxCredits: Number(e.target.value) },
              })
            }
          />
        </div>
      </section>

      <section className="space-y-4 rounded-xl border border-border-subtle bg-surface p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-ink">Courses ({payload.courses.length})</h2>
          <Badge variant={payload.courses.length > 0 ? "success" : "warning"}>
            {payload.courses.length > 0 ? "Ready" : "Add >= 1"}
          </Badge>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Input
            label="Course Code"
            placeholder="CS101"
            value={code}
            error={fieldErrors.code}
            onChange={(e) => setCode(e.target.value)}
          />
          <Input
            label="Course Title"
            placeholder="Data Structures"
            value={title}
            error={fieldErrors.title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <Input
            label="Credits"
            type="number"
            step="0.5"
            value={credits}
            error={fieldErrors.credits}
            onChange={(e) => setCredits(e.target.value)}
          />
          <Input
            label="Department Code"
            placeholder="CSE"
            value={departmentCode}
            error={fieldErrors.departmentCode}
            onChange={(e) => setDepartmentCode(e.target.value)}
          />
          <Select
            label="Category"
            value={category}
            onChange={(e) => setCategory(e.target.value as CourseCategory)}
            options={[
              { value: "CORE", label: "CORE" },
              { value: "ELECTIVE", label: "ELECTIVE" },
              { value: "LAB", label: "LAB" },
              { value: "ABILITY", label: "ABILITY" },
              { value: "SKILL", label: "SKILL" },
            ]}
          />
          <Input
            label="Expected Enrollment"
            type="number"
            min={0}
            value={expectedEnrollment}
            error={fieldErrors.expectedEnrollment}
            onChange={(e) => setExpectedEnrollment(e.target.value)}
          />
        </div>

        {formError ? <FormSummaryAlert formError={formError} /> : null}

        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={handleSaveCourse}>
            {editingId ? "Update Course" : "Add Course"}
          </Button>
          {editingId ? (
            <Button type="button" variant="secondary" size="sm" onClick={resetForm}>
              Cancel Edit
            </Button>
          ) : null}
        </div>

        {payload.courses.length > 0 ? (
          <ul className="space-y-2">
            {payload.courses.map((course) => (
              <li
                key={course.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-ink">
                    {course.code} — {course.title}
                  </span>
                  <span className="ml-2 text-ink-secondary">
                    {course.departmentCode} · {course.credits} cr · {course.expectedEnrollment}{" "}
                    students
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Badge variant="neutral">{course.category}</Badge>
                  <Button type="button" variant="ghost" size="sm" onClick={() => startEdit(course)}>
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      onChange({
                        ...payload,
                        courses: payload.courses.filter((item) => item.id !== course.id),
                      })
                    }
                  >
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="space-y-4 rounded-xl border border-border-subtle bg-surface p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-ink">Rooms ({payload.rooms.length})</h2>
          <Badge variant={payload.rooms.length > 0 ? "success" : "warning"}>
            {payload.rooms.length > 0 ? "Ready" : "Add >= 1"}
          </Badge>
        </div>
        <SharedRoomsEditor
          rooms={payload.rooms}
          onChange={(nextRooms) => onChange({ ...payload, rooms: nextRooms })}
        />
      </section>

      <section className="space-y-4 rounded-xl border border-border-subtle bg-surface p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-ink">
            Time Slots ({payload.timeSlots.length})
          </h2>
          <Badge variant={payload.timeSlots.length > 0 ? "success" : "warning"}>
            {payload.timeSlots.length > 0 ? "Ready" : "Add >= 1"}
          </Badge>
        </div>
        <SharedTimeSlotsEditor
          timeSlots={payload.timeSlots}
          onChange={(nextSlots) => onChange({ ...payload, timeSlots: nextSlots })}
        />
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Student Arrangement Manual Editor                                       */
/* -------------------------------------------------------------------------- */

export function StudentArrangementManualEditor({
  payload,
  onChange,
}: {
  payload: StudentArrangementInputPayload;
  onChange: (next: StudentArrangementInputPayload) => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [studentNumber, setStudentNumber] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [cohort, setCohort] = useState(payload.cohortLabel);
  const [departmentCode, setDepartmentCode] = useState("CSE");
  const [verifiedSkills, setVerifiedSkills] = useState("typescript, testing");
  const [isExcluded, setIsExcluded] = useState(false);
  const [exclusionReason, setExclusionReason] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);

  function resetForm() {
    setEditingId(null);
    setStudentNumber("");
    setDisplayName("");
    setCohort(payload.cohortLabel);
    setDepartmentCode("CSE");
    setVerifiedSkills("typescript, testing");
    setIsExcluded(false);
    setExclusionReason("");
    setFieldErrors({});
    setFormError(undefined);
  }

  function handleSaveStudent() {
    const candidate: StudentRosterEntry = {
      id: editingId ?? createClientUuid(),
      studentNumber: studentNumber.trim(),
      displayName: displayName.trim(),
      cohort: cohort.trim(),
      departmentCode: departmentCode.trim(),
      verifiedSkills: verifiedSkills
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      isExcluded,
      exclusionReason: isExcluded ? exclusionReason.trim() : undefined,
    };

    const result = validateStudentEntity(candidate);
    if (!result.ok || !result.data) {
      setFieldErrors(result.fieldErrors);
      setFormError(result.formError);
      return;
    }

    const nextStudents = editingId
      ? payload.students.map((item) => (item.id === editingId ? result.data! : item))
      : [...payload.students, result.data];
    onChange({ ...payload, students: nextStudents });
    resetForm();
  }

  function startEdit(student: StudentRosterEntry) {
    setEditingId(student.id);
    setStudentNumber(student.studentNumber);
    setDisplayName(student.displayName);
    setCohort(student.cohort);
    setDepartmentCode(student.departmentCode);
    setVerifiedSkills(student.verifiedSkills.join(", "));
    setIsExcluded(Boolean(student.isExcluded));
    setExclusionReason(student.exclusionReason ?? "");
    setFieldErrors({});
    setFormError(undefined);
  }

  return (
    <div className="space-y-6">
      <section className="space-y-3 rounded-xl border border-border-subtle bg-surface p-5">
        <h2 className="text-base font-semibold text-ink">Cohort & Team Policy</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <Input
            label="Cohort Label"
            value={payload.cohortLabel}
            onChange={(e) => onChange({ ...payload, cohortLabel: e.target.value })}
          />
          <Input
            label="Min Team Size"
            type="number"
            min={1}
            value={String(payload.policy.minSize)}
            onChange={(e) =>
              onChange({
                ...payload,
                policy: { ...payload.policy, minSize: Number(e.target.value) },
              })
            }
          />
          <Input
            label="Max Team Size"
            type="number"
            min={1}
            value={String(payload.policy.maxSize)}
            onChange={(e) =>
              onChange({
                ...payload,
                policy: { ...payload.policy, maxSize: Number(e.target.value) },
              })
            }
          />
        </div>
      </section>

      <section className="space-y-4 rounded-xl border border-border-subtle bg-surface p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-ink">Students ({payload.students.length})</h2>
          <Badge variant={payload.students.length > 0 ? "success" : "warning"}>
            {payload.students.length > 0 ? "Ready" : "Add >= 1"}
          </Badge>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Input
            label="Student Number"
            placeholder="STU-2026-001"
            value={studentNumber}
            error={fieldErrors.studentNumber}
            onChange={(e) => setStudentNumber(e.target.value)}
          />
          <Input
            label="Display Name"
            placeholder="Student Alpha"
            value={displayName}
            error={fieldErrors.displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
          <Input
            label="Cohort"
            placeholder="BTech-2026"
            value={cohort}
            error={fieldErrors.cohort}
            onChange={(e) => setCohort(e.target.value)}
          />
          <Input
            label="Department Code"
            placeholder="CSE"
            value={departmentCode}
            error={fieldErrors.departmentCode}
            onChange={(e) => setDepartmentCode(e.target.value)}
          />
          <Input
            label="Verified Skills (comma-sep)"
            placeholder="typescript, react"
            value={verifiedSkills}
            error={fieldErrors.verifiedSkills}
            onChange={(e) => setVerifiedSkills(e.target.value)}
          />
          <div className="flex items-end pb-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-ink">
              <input
                type="checkbox"
                checked={isExcluded}
                onChange={(e) => setIsExcluded(e.target.checked)}
                className="h-4 w-4 rounded border-border-strong"
              />
              Exclude from team assignment
            </label>
          </div>
        </div>

        {isExcluded ? (
          <Input
            label="Exclusion Reason *"
            placeholder="Independent study project"
            value={exclusionReason}
            error={fieldErrors.exclusionReason}
            onChange={(e) => setExclusionReason(e.target.value)}
          />
        ) : null}

        {formError ? <FormSummaryAlert formError={formError} /> : null}

        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={handleSaveStudent}>
            {editingId ? "Update Student" : "Add Student"}
          </Button>
          {editingId ? (
            <Button type="button" variant="secondary" size="sm" onClick={resetForm}>
              Cancel Edit
            </Button>
          ) : null}
        </div>

        {payload.students.length > 0 ? (
          <ul className="space-y-2">
            {payload.students.map((student) => (
              <li
                key={student.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-ink">
                    {student.studentNumber} — {student.displayName}
                  </span>
                  <span className="ml-2 text-ink-secondary">
                    {student.departmentCode} · Skills: {student.verifiedSkills.join(", ") || "None"}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Badge variant={student.isExcluded ? "warning" : "success"}>
                    {student.isExcluded ? "Excluded" : "Eligible"}
                  </Badge>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => startEdit(student)}
                  >
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      onChange({
                        ...payload,
                        students: payload.students.filter((item) => item.id !== student.id),
                      })
                    }
                  >
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Exam Seating Manual Editor                                              */
/* -------------------------------------------------------------------------- */

export function ExamSeatingManualEditor({
  payload,
  onChange,
}: {
  payload: ExamSeatingInputPayload;
  onChange: (next: ExamSeatingInputPayload) => void;
}) {
  const [editingCandidateId, setEditingCandidateId] = useState<string | null>(null);
  const [candidateNumber, setCandidateNumber] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [cohort, setCohort] = useState("CSE-A");
  const [courseCode, setCourseCode] = useState("CS201");
  const [candidateErrors, setCandidateErrors] = useState<Record<string, string>>({});
  const [candidateFormError, setCandidateFormError] = useState<string | undefined>(undefined);

  const [editingRoomId, setEditingRoomId] = useState<string | null>(null);
  const [roomCode, setRoomCode] = useState("");
  const [roomName, setRoomName] = useState("");
  const [roomRows, setRoomRows] = useState("4");
  const [roomCols, setRoomCols] = useState("5");
  const [roomErrors, setRoomErrors] = useState<Record<string, string>>({});
  const [roomFormError, setRoomFormError] = useState<string | undefined>(undefined);

  function resetCandidateForm() {
    setEditingCandidateId(null);
    setCandidateNumber("");
    setDisplayName("");
    setCohort("CSE-A");
    setCourseCode("CS201");
    setCandidateErrors({});
    setCandidateFormError(undefined);
  }

  function handleSaveCandidate() {
    const candidate: ExamCandidate = {
      id: editingCandidateId ?? createClientUuid(),
      candidateNumber: candidateNumber.trim(),
      displayName: displayName.trim(),
      cohort: cohort.trim(),
      courseCode: courseCode.trim(),
    };
    const result = validateExamCandidateEntity(candidate);
    if (!result.ok || !result.data) {
      setCandidateErrors(result.fieldErrors);
      setCandidateFormError(result.formError);
      return;
    }
    const next = editingCandidateId
      ? payload.candidates.map((item) => (item.id === editingCandidateId ? result.data! : item))
      : [...payload.candidates, result.data];
    onChange({ ...payload, candidates: next });
    resetCandidateForm();
  }

  function resetRoomForm() {
    setEditingRoomId(null);
    setRoomCode("");
    setRoomName("");
    setRoomRows("4");
    setRoomCols("5");
    setRoomErrors({});
    setRoomFormError(undefined);
  }

  function handleSaveRoom() {
    const id = editingRoomId ?? createClientUuid();
    const rowsNum = Number(roomRows);
    const colsNum = Number(roomCols);
    const candidate: ExamRoom = {
      id,
      code: roomCode.trim(),
      name: roomName.trim(),
      rows: Number.isInteger(rowsNum) ? rowsNum : 0,
      columns: Number.isInteger(colsNum) ? colsNum : 0,
      seats: buildExamSeatsForDimensions(id, Math.max(0, rowsNum || 0), Math.max(0, colsNum || 0)),
    };
    const result = validateExamRoomEntity(candidate);
    if (!result.ok || !result.data) {
      setRoomErrors(result.fieldErrors);
      setRoomFormError(result.formError);
      return;
    }
    const next = editingRoomId
      ? payload.rooms.map((item) => (item.id === editingRoomId ? result.data! : item))
      : [...payload.rooms, result.data];
    onChange({ ...payload, rooms: next });
    resetRoomForm();
  }

  return (
    <div className="space-y-6">
      <section className="space-y-3 rounded-xl border border-border-subtle bg-surface p-5">
        <h2 className="text-base font-semibold text-ink">Exam Session & Separation Policy</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            label="Session Code"
            value={payload.session.code}
            onChange={(e) =>
              onChange({ ...payload, session: { ...payload.session, code: e.target.value } })
            }
          />
          <Input
            label="Exam Date"
            type="date"
            value={payload.session.examDate}
            onChange={(e) =>
              onChange({ ...payload, session: { ...payload.session, examDate: e.target.value } })
            }
          />
          <Input
            label="Start Time"
            value={payload.session.startTime}
            onChange={(e) =>
              onChange({ ...payload, session: { ...payload.session, startTime: e.target.value } })
            }
          />
          <Input
            label="Minimum Seat Gap"
            type="number"
            min={0}
            value={String(payload.policy.minimumSeatGap)}
            onChange={(e) =>
              onChange({
                ...payload,
                policy: { ...payload.policy, minimumSeatGap: Number(e.target.value) },
              })
            }
          />
        </div>
      </section>

      <section className="space-y-4 rounded-xl border border-border-subtle bg-surface p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-ink">
            Exam Candidates ({payload.candidates.length})
          </h2>
          <Badge variant={payload.candidates.length > 0 ? "success" : "warning"}>
            {payload.candidates.length > 0 ? "Ready" : "Add >= 1"}
          </Badge>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            label="Candidate Number"
            placeholder="EX-101"
            value={candidateNumber}
            error={candidateErrors.candidateNumber}
            onChange={(e) => setCandidateNumber(e.target.value)}
          />
          <Input
            label="Display Name"
            placeholder="Candidate One"
            value={displayName}
            error={candidateErrors.displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
          <Input
            label="Cohort"
            placeholder="CSE-A"
            value={cohort}
            error={candidateErrors.cohort}
            onChange={(e) => setCohort(e.target.value)}
          />
          <Input
            label="Course Code"
            placeholder="CS201"
            value={courseCode}
            error={candidateErrors.courseCode}
            onChange={(e) => setCourseCode(e.target.value)}
          />
        </div>

        {candidateFormError ? <FormSummaryAlert formError={candidateFormError} /> : null}

        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={handleSaveCandidate}>
            {editingCandidateId ? "Update Candidate" : "Add Candidate"}
          </Button>
          {editingCandidateId ? (
            <Button type="button" variant="secondary" size="sm" onClick={resetCandidateForm}>
              Cancel Edit
            </Button>
          ) : null}
        </div>

        {payload.candidates.length > 0 ? (
          <ul className="space-y-2">
            {payload.candidates.map((cand) => (
              <li
                key={cand.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-ink">
                    {cand.candidateNumber} — {cand.displayName}
                  </span>
                  <span className="ml-2 text-ink-secondary">
                    {cand.courseCode} · {cand.cohort}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setEditingCandidateId(cand.id);
                      setCandidateNumber(cand.candidateNumber);
                      setDisplayName(cand.displayName);
                      setCohort(cand.cohort);
                      setCourseCode(cand.courseCode);
                    }}
                  >
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      onChange({
                        ...payload,
                        candidates: payload.candidates.filter((item) => item.id !== cand.id),
                      })
                    }
                  >
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="space-y-4 rounded-xl border border-border-subtle bg-surface p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-ink">Exam Rooms ({payload.rooms.length})</h2>
          <Badge variant={payload.rooms.length > 0 ? "success" : "warning"}>
            {payload.rooms.length > 0 ? "Ready" : "Add >= 1"}
          </Badge>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            label="Room Code"
            placeholder="EXAM-A"
            value={roomCode}
            error={roomErrors.code}
            onChange={(e) => setRoomCode(e.target.value)}
          />
          <Input
            label="Room Name"
            placeholder="Main Exam Hall A"
            value={roomName}
            error={roomErrors.name}
            onChange={(e) => setRoomName(e.target.value)}
          />
          <Input
            label="Rows"
            type="number"
            min={1}
            value={roomRows}
            error={roomErrors.rows}
            onChange={(e) => setRoomRows(e.target.value)}
          />
          <Input
            label="Columns"
            type="number"
            min={1}
            value={roomCols}
            error={roomErrors.columns}
            onChange={(e) => setRoomCols(e.target.value)}
          />
        </div>

        {roomFormError ? <FormSummaryAlert formError={roomFormError} /> : null}

        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={handleSaveRoom}>
            {editingRoomId ? "Update Exam Room" : "Add Exam Room"}
          </Button>
          {editingRoomId ? (
            <Button type="button" variant="secondary" size="sm" onClick={resetRoomForm}>
              Cancel Edit
            </Button>
          ) : null}
        </div>

        {payload.rooms.length > 0 ? (
          <ul className="space-y-2">
            {payload.rooms.map((room) => (
              <li
                key={room.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-ink">
                    {room.code} — {room.name}
                  </span>
                  <span className="ml-2 text-ink-secondary">
                    {room.rows}x{room.columns} grid ({room.seats.length} seats)
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setEditingRoomId(room.id);
                      setRoomCode(room.code);
                      setRoomName(room.name);
                      setRoomRows(String(room.rows));
                      setRoomCols(String(room.columns));
                    }}
                  >
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      onChange({
                        ...payload,
                        rooms: payload.rooms.filter((item) => item.id !== room.id),
                      })
                    }
                  >
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Teacher Schedule Manual Editor                                          */
/* -------------------------------------------------------------------------- */

export function TeacherScheduleManualEditor({
  payload,
  onChange,
}: {
  payload: TeacherScheduleInputPayload;
  onChange: (next: TeacherScheduleInputPayload) => void;
}) {
  const [editingFacultyId, setEditingFacultyId] = useState<string | null>(null);
  const [facultyCode, setFacultyCode] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [departmentCode, setDepartmentCode] = useState("CSE");
  const [minHours, setMinHours] = useState("6");
  const [maxHours, setMaxHours] = useState("16");
  const [maxConsec, setMaxConsec] = useState("3");
  const [facultyErrors, setFacultyErrors] = useState<Record<string, string>>({});
  const [facultyFormError, setFacultyFormError] = useState<string | undefined>(undefined);

  const [reqCourseCode, setReqCourseCode] = useState("");
  const [reqClassGroup, setReqClassGroup] = useState("CSE-3A");
  const [reqFacultyId, setReqFacultyId] = useState("");
  const [reqSessions, setReqSessions] = useState("3");
  const [reqClassSize, setReqClassSize] = useState("55");
  const [reqErrors, setReqErrors] = useState<Record<string, string>>({});
  const [reqFormError, setReqFormError] = useState<string | undefined>(undefined);

  function resetFacultyForm() {
    setEditingFacultyId(null);
    setFacultyCode("");
    setDisplayName("");
    setDepartmentCode("CSE");
    setMinHours("6");
    setMaxHours("16");
    setMaxConsec("3");
    setFacultyErrors({});
    setFacultyFormError(undefined);
  }

  function handleSaveFaculty() {
    const candidate: FacultyMember = {
      id: editingFacultyId ?? createClientUuid(),
      facultyCode: facultyCode.trim(),
      displayName: displayName.trim(),
      departmentCode: departmentCode.trim(),
      minWeeklyHours: Number(minHours),
      maxWeeklyHours: Number(maxHours),
      maxConsecutiveHours: Number(maxConsec),
      availableWindows: [],
    };
    const result = validateFacultyEntity(candidate);
    if (!result.ok || !result.data) {
      setFacultyErrors(result.fieldErrors);
      setFacultyFormError(result.formError);
      return;
    }
    const nextFaculty = editingFacultyId
      ? payload.faculty.map((item) => (item.id === editingFacultyId ? result.data! : item))
      : [...payload.faculty, result.data];
    onChange({ ...payload, faculty: nextFaculty });
    if (!reqFacultyId) {
      setReqFacultyId(result.data.id);
    }
    resetFacultyForm();
  }

  function handleAddRequirement() {
    const selectedFacultyId = reqFacultyId || payload.faculty[0]?.id || "";
    const candidate: TeachingRequirement = {
      id: createClientUuid(),
      courseCode: reqCourseCode.trim(),
      classGroup: reqClassGroup.trim(),
      facultyId: selectedFacultyId,
      sessionsPerWeek: Number(reqSessions),
      requiredCapabilities: [],
      classSize: Number(reqClassSize),
    };
    const result = validateTeachingRequirementEntity(candidate);
    if (!result.ok || !result.data) {
      setReqErrors(result.fieldErrors);
      setReqFormError(result.formError);
      return;
    }
    onChange({ ...payload, requirements: [...payload.requirements, result.data] });
    setReqCourseCode("");
    setReqErrors({});
    setReqFormError(undefined);
  }

  return (
    <div className="space-y-6">
      <section className="space-y-3 rounded-xl border border-border-subtle bg-surface p-5">
        <h2 className="text-base font-semibold text-ink">Schedule Term</h2>
        <Input
          label="Academic Term"
          value={payload.academicTerm}
          onChange={(e) => onChange({ ...payload, academicTerm: e.target.value })}
        />
      </section>

      <section className="space-y-4 rounded-xl border border-border-subtle bg-surface p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-ink">Faculty ({payload.faculty.length})</h2>
          <Badge variant={payload.faculty.length > 0 ? "success" : "warning"}>
            {payload.faculty.length > 0 ? "Ready" : "Add >= 1"}
          </Badge>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Input
            label="Faculty Code"
            placeholder="FAC-101"
            value={facultyCode}
            error={facultyErrors.facultyCode}
            onChange={(e) => setFacultyCode(e.target.value)}
          />
          <Input
            label="Display Name"
            placeholder="Instructor One"
            value={displayName}
            error={facultyErrors.displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
          <Input
            label="Department Code"
            placeholder="CSE"
            value={departmentCode}
            error={facultyErrors.departmentCode}
            onChange={(e) => setDepartmentCode(e.target.value)}
          />
          <Input
            label="Min Weekly Hours"
            type="number"
            min={0}
            value={minHours}
            error={facultyErrors.minWeeklyHours}
            onChange={(e) => setMinHours(e.target.value)}
          />
          <Input
            label="Max Weekly Hours"
            type="number"
            min={0}
            value={maxHours}
            error={facultyErrors.maxWeeklyHours}
            onChange={(e) => setMaxHours(e.target.value)}
          />
          <Input
            label="Max Consecutive Hours"
            type="number"
            min={1}
            value={maxConsec}
            error={facultyErrors.maxConsecutiveHours}
            onChange={(e) => setMaxConsec(e.target.value)}
          />
        </div>

        {facultyFormError ? <FormSummaryAlert formError={facultyFormError} /> : null}

        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={handleSaveFaculty}>
            {editingFacultyId ? "Update Faculty" : "Add Faculty"}
          </Button>
          {editingFacultyId ? (
            <Button type="button" variant="secondary" size="sm" onClick={resetFacultyForm}>
              Cancel Edit
            </Button>
          ) : null}
        </div>

        {payload.faculty.length > 0 ? (
          <ul className="space-y-2">
            {payload.faculty.map((member) => (
              <li
                key={member.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-ink">
                    {member.facultyCode} — {member.displayName}
                  </span>
                  <span className="ml-2 text-ink-secondary">
                    {member.departmentCode} · {member.minWeeklyHours}–{member.maxWeeklyHours}h/wk
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setEditingFacultyId(member.id);
                      setFacultyCode(member.facultyCode);
                      setDisplayName(member.displayName);
                      setDepartmentCode(member.departmentCode);
                      setMinHours(String(member.minWeeklyHours));
                      setMaxHours(String(member.maxWeeklyHours));
                      setMaxConsec(String(member.maxConsecutiveHours));
                    }}
                  >
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      onChange({
                        ...payload,
                        faculty: payload.faculty.filter((item) => item.id !== member.id),
                        requirements: payload.requirements.filter(
                          (req) => req.facultyId !== member.id
                        ),
                      })
                    }
                  >
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="space-y-4 rounded-xl border border-border-subtle bg-surface p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-ink">
            Teaching Requirements ({payload.requirements.length})
          </h2>
          <Badge variant={payload.requirements.length > 0 ? "success" : "warning"}>
            {payload.requirements.length > 0 ? "Ready" : "Add >= 1"}
          </Badge>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Input
            label="Course Code"
            placeholder="CS301"
            value={reqCourseCode}
            error={reqErrors.courseCode}
            onChange={(e) => setReqCourseCode(e.target.value)}
          />
          <Input
            label="Class Group"
            placeholder="CSE-3A"
            value={reqClassGroup}
            error={reqErrors.classGroup}
            onChange={(e) => setReqClassGroup(e.target.value)}
          />
          <Select
            label="Assigned Faculty"
            value={reqFacultyId || payload.faculty[0]?.id || ""}
            error={reqErrors.facultyId}
            options={
              payload.faculty.length > 0
                ? payload.faculty.map((f) => ({
                    value: f.id,
                    label: `${f.facultyCode} (${f.displayName})`,
                  }))
                : [{ value: "", label: "Add faculty above first" }]
            }
            onChange={(e) => setReqFacultyId(e.target.value)}
          />
          <Input
            label="Sessions / Week"
            type="number"
            min={1}
            value={reqSessions}
            error={reqErrors.sessionsPerWeek}
            onChange={(e) => setReqSessions(e.target.value)}
          />
          <Input
            label="Class Size"
            type="number"
            min={1}
            value={reqClassSize}
            error={reqErrors.classSize}
            onChange={(e) => setReqClassSize(e.target.value)}
          />
        </div>

        {reqFormError ? <FormSummaryAlert formError={reqFormError} /> : null}

        <Button
          type="button"
          size="sm"
          disabled={payload.faculty.length === 0}
          onClick={handleAddRequirement}
        >
          Add Teaching Requirement
        </Button>

        {payload.requirements.length > 0 ? (
          <ul className="space-y-2">
            {payload.requirements.map((req) => (
              <li
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-ink">
                    {req.courseCode} ({req.classGroup})
                  </span>
                  <span className="ml-2 text-ink-secondary">
                    {req.sessionsPerWeek} sessions/wk · {req.classSize} students
                  </span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    onChange({
                      ...payload,
                      requirements: payload.requirements.filter((item) => item.id !== req.id),
                    })
                  }
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="space-y-4 rounded-xl border border-border-subtle bg-surface p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-ink">Rooms ({payload.rooms.length})</h2>
          <Badge variant={payload.rooms.length > 0 ? "success" : "warning"}>
            {payload.rooms.length > 0 ? "Ready" : "Add >= 1"}
          </Badge>
        </div>
        <SharedRoomsEditor
          rooms={payload.rooms}
          onChange={(nextRooms) => onChange({ ...payload, rooms: nextRooms })}
        />
      </section>

      <section className="space-y-4 rounded-xl border border-border-subtle bg-surface p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-ink">
            Time Slots ({payload.timeSlots.length})
          </h2>
          <Badge variant={payload.timeSlots.length > 0 ? "success" : "warning"}>
            {payload.timeSlots.length > 0 ? "Ready" : "Add >= 1"}
          </Badge>
        </div>
        <SharedTimeSlotsEditor
          timeSlots={payload.timeSlots}
          onChange={(nextSlots) => onChange({ ...payload, timeSlots: nextSlots })}
        />
      </section>
    </div>
  );
}
