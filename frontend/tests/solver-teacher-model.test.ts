import assert from "node:assert/strict";
import test from "node:test";
import { teacherScheduleInputSchema } from "../src/schemas/index.ts";
import {
  buildTeacherScheduleModel,
  createSampleTeacherScheduleInput,
  deterministicUuid,
  validateTeacherScheduleModel,
} from "../src/server/solver/index.ts";

test("CP-60 sample teacher schedule fixture passes Zod schema and model validation", () => {
  const input = createSampleTeacherScheduleInput();
  const parsed = teacherScheduleInputSchema.safeParse(input);
  assert.equal(parsed.success, true, parsed.success ? "" : JSON.stringify(parsed.error.issues));

  const validation = validateTeacherScheduleModel(input);
  assert.equal(validation.isValid, true, JSON.stringify(validation.issues));

  const model = buildTeacherScheduleModel(input);
  assert.equal(model.faculty.length, 2);
  assert.equal(model.requirements.length, 3);
  const drSen = model.faculty.find((f) => f.facultyCode === "FAC-SEN")!;
  assert.equal(model.requiredSessionsByFacultyId.get(drSen.id), 3);
  assert.equal(model.availableSlotIdsByFacultyId.get(drSen.id)?.size, 5);
});

test("CP-60 detects missing/overlapping availability, workload bounds, and incompatible rooms", () => {
  const base = createSampleTeacherScheduleInput();
  const mon1 = base.timeSlots[0]!;
  const overlappingSlotId = deterministicUuid("demo-tch-slot", "MON-0930-OVERLAP");
  const unknownSlotId = deterministicUuid("demo-tch-slot", "MISSING");

  const mutated = {
    ...base,
    timeSlots: [
      ...base.timeSlots,
      {
        id: overlappingSlotId,
        code: "MON-OV",
        day: "MON" as const,
        startTime: "09:30",
        endTime: "10:30",
        label: "Monday 09:30–10:30",
      },
    ],
    faculty: [
      {
        ...base.faculty[0]!,
        minWeeklyHours: 8,
        maxWeeklyHours: 2, // invalid min > max AND < required 3
        availableWindows: [
          {
            day: "MON" as const,
            slotIds: [mon1.id, overlappingSlotId, unknownSlotId],
          },
          {
            day: "TUE" as const,
            slotIds: [mon1.id], // day mismatch
          },
        ],
      },
      base.faculty[1]!,
    ],
    requirements: [
      ...base.requirements,
      {
        id: deterministicUuid("demo-req", "IMPOSSIBLE"),
        courseCode: "CHEM404",
        classGroup: "CSE-B",
        facultyId: deterministicUuid("demo-faculty", "UNKNOWN"),
        sessionsPerWeek: 1,
        requiredCapabilities: ["wet-lab"],
        classSize: 200,
      },
    ],
  };

  const result = validateTeacherScheduleModel(mutated);
  assert.equal(result.isValid, false);
  const codes = new Set(result.issues.map((i) => i.code));
  assert.equal(codes.has("INVALID_WORKLOAD_BOUNDS"), true);
  assert.equal(codes.has("UNKNOWN_AVAILABILITY_SLOT"), true);
  assert.equal(codes.has("AVAILABILITY_DAY_MISMATCH"), true);
  assert.equal(codes.has("OVERLAPPING_AVAILABILITY_SLOTS"), true);
  assert.equal(codes.has("INSUFFICIENT_AVAILABILITY"), true);
  assert.equal(codes.has("EXCEEDS_MAX_WEEKLY_HOURS"), true);
  assert.equal(codes.has("UNKNOWN_FACULTY_REFERENCE"), true);
  assert.equal(codes.has("NO_COMPATIBLE_ROOM"), true);
});
