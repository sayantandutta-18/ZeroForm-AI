import type { DayOfWeek, TimeSlot } from "../types/index.ts";

export interface TimetableGridEntry {
  id: string;
  slotId: string;
  title: string;
  subtitle: string;
  badge?: string;
  isLocked?: boolean;
  hasConflict?: boolean;
}

export interface TimetableGridRow {
  timeWindow: string;
  cellsByDay: Partial<Record<DayOfWeek, TimetableGridEntry[]>>;
}

export interface WeeklyTimetableGridModel {
  days: readonly DayOfWeek[];
  rows: readonly TimetableGridRow[];
}

const DAY_ORDER: readonly DayOfWeek[] = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];

export function buildWeeklyTimetableGrid(
  timeSlots: readonly TimeSlot[],
  entries: readonly TimetableGridEntry[]
): WeeklyTimetableGridModel {
  const slotMap = new Map<string, TimeSlot>(timeSlots.map((slot) => [slot.id, slot]));

  const presentDays = new Set<DayOfWeek>();
  const timeWindowsSet = new Set<string>();

  for (const slot of timeSlots) {
    presentDays.add(slot.day);
    timeWindowsSet.add(`${slot.startTime}–${slot.endTime}`);
  }

  for (const entry of entries) {
    const slot = slotMap.get(entry.slotId);
    if (slot) {
      presentDays.add(slot.day);
      timeWindowsSet.add(`${slot.startTime}–${slot.endTime}`);
    }
  }

  const days =
    presentDays.size > 0
      ? DAY_ORDER.filter((day) => presentDays.has(day))
      : (["MON", "TUE", "WED", "THU", "FRI"] as const);

  const sortedWindows = Array.from(timeWindowsSet).sort((a, b) => a.localeCompare(b));

  const rows: TimetableGridRow[] = sortedWindows.map((timeWindow) => {
    const cellsByDay: Partial<Record<DayOfWeek, TimetableGridEntry[]>> = {};
    for (const day of days) {
      cellsByDay[day] = [];
    }

    for (const entry of entries) {
      const slot = slotMap.get(entry.slotId);
      if (!slot) {
        continue;
      }
      const entryWindow = `${slot.startTime}–${slot.endTime}`;
      if (entryWindow === timeWindow) {
        cellsByDay[slot.day]?.push(entry);
      }
    }

    return {
      timeWindow,
      cellsByDay,
    };
  });

  return { days, rows };
}
