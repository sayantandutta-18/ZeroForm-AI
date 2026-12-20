import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { buildWeeklyTimetableGrid } from "../src/lib/timetable-grid.ts";
import type { TimeSlot } from "../src/types/index.ts";

test("CP-69 builds chronological Day x TimeWindow grid across shared timetable workflows", () => {
  const slots: TimeSlot[] = [
    {
      id: "10000000-0000-4000-8000-000000000002",
      code: "TUE-10",
      day: "TUE",
      startTime: "10:00",
      endTime: "11:00",
      label: "Tue 10–11",
    },
    {
      id: "10000000-0000-4000-8000-000000000001",
      code: "MON-09",
      day: "MON",
      startTime: "09:00",
      endTime: "10:00",
      label: "Mon 09–10",
    },
  ];

  const model = buildWeeklyTimetableGrid(slots, [
    {
      id: "e1",
      slotId: "10000000-0000-4000-8000-000000000001",
      title: "CS101 (A)",
      subtitle: "LH-101 · 60 students",
      isLocked: true,
    },
    {
      id: "e2",
      slotId: "10000000-0000-4000-8000-000000000002",
      title: "CS201 (A)",
      subtitle: "LH-102 · 45 students",
      hasConflict: true,
      badge: "Clash",
    },
  ]);

  assert.deepEqual(model.days, ["MON", "TUE"]);
  assert.deepEqual(
    model.rows.map((r) => r.timeWindow),
    ["09:00–10:00", "10:00–11:00"]
  );
  assert.equal(model.rows[0]?.cellsByDay.MON?.[0]?.title, "CS101 (A)");
  assert.equal(model.rows[1]?.cellsByDay.TUE?.[0]?.hasConflict, true);
});

test("CP-69 unified canvas components and grid helpers remain decoupled from server modules", () => {
  const libSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src", "lib", "timetable-grid.ts"),
    "utf8"
  );
  const frameSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src", "components", "workspace", "UnifiedResultCanvasFrame.tsx"),
    "utf8"
  );
  const gridSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src", "components", "workspace", "WeeklyTimetableGrid.tsx"),
    "utf8"
  );
  assert.equal(libSrc.includes("@/server"), false);
  assert.equal(frameSrc.includes("@/server"), false);
  assert.equal(gridSrc.includes("@/server"), false);
});
