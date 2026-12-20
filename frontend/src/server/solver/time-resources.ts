/**
 * Pure deterministic time, date range, availability window, and room/resource
 * primitives for the ZeroForm AI scheduling engine (CP-52).
 *
 * Pure module: no UI, database, network, system clock, or randomness dependencies.
 * Timezone conversions use deterministic IANA timezone formatting via `Intl.DateTimeFormat`.
 */

import type { AvailabilityWindow, DayOfWeek, RoomResource, TimeSlot, Uuid } from "@/types";

/* -------------------------------------------------------------------------- */
/* Constants & Types                                                          */
/* -------------------------------------------------------------------------- */

export const DAYS_OF_WEEK: readonly DayOfWeek[] = [
  "MON",
  "TUE",
  "WED",
  "THU",
  "FRI",
  "SAT",
  "SUN",
] as const;

export const DAY_OF_WEEK_INDEX: Readonly<Record<DayOfWeek, number>> = {
  MON: 0,
  TUE: 1,
  WED: 2,
  THU: 3,
  FRI: 4,
  SAT: 5,
  SUN: 6,
};

export const MINUTES_PER_DAY = 1440;
export const MINUTES_PER_WEEK = MINUTES_PER_DAY * 7;

const TIME_24H_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

const SHORT_WEEKDAY_TO_DAY: Readonly<Record<string, DayOfWeek>> = {
  Mon: "MON",
  Tue: "TUE",
  Wed: "WED",
  Thu: "THU",
  Fri: "FRI",
  Sat: "SAT",
  Sun: "SUN",
};

/**
 * Half-open time interval `[startMinute, endMinute)`.
 * For overnight intervals (e.g. 22:00 to 02:00), `endMinute` extends beyond 1440.
 */
export interface TimeInterval {
  readonly startTime: string;
  readonly endTime: string;
  readonly startMinute: number;
  readonly endMinute: number;
  readonly durationMinutes: number;
  readonly isOvernight: boolean;
}

/**
 * Half-open normalized weekly interval `[startWeekMinute, endWeekMinute)` within `[0, 10080)`.
 */
export interface WeeklySegment {
  readonly startWeekMinute: number;
  readonly endWeekMinute: number;
}

/**
 * Inclusive calendar date range `[startDate, endDate]` in `YYYY-MM-DD`.
 */
export interface DateRange {
  readonly startDate: string;
  readonly endDate: string;
  readonly startEpochDay: number;
  readonly endEpochDay: number;
  readonly dayCount: number;
}

export interface ZonedLocalDateTime {
  readonly instantIso: string;
  readonly timeZone: string;
  readonly date: string;
  readonly dayOfWeek: DayOfWeek;
  readonly time: string;
  readonly minutesFromMidnight: number;
}

export interface CapabilityCheckResult {
  readonly satisfied: boolean;
  readonly missing: readonly string[];
}

export interface RoomFitResult {
  readonly compatible: boolean;
  readonly roomId: Uuid;
  readonly capacityDelta: number;
  readonly capacityOk: boolean;
  readonly missingCapabilities: readonly string[];
}

/* -------------------------------------------------------------------------- */
/* Time Parsing, Formatting & Interval Primitives                             */
/* -------------------------------------------------------------------------- */

/**
 * Strictly parses a 24-hour `HH:MM` string into minutes from midnight (`0..1439`).
 */
export function parseTimeToMinutes(hhmm: string): number {
  const match = TIME_24H_REGEX.exec(hhmm.trim());
  if (!match) {
    throw new Error(`Invalid 24-hour time "${hhmm}". Expected HH:MM (00:00–23:59).`);
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours * 60 + minutes;
}

/**
 * Formats a minute offset (wrapped modulo 1440) as `HH:MM`.
 */
export function formatMinutesToTime(minutes: number): string {
  if (!Number.isFinite(minutes)) {
    throw new Error(`Invalid minute value "${minutes}". Expected a finite number.`);
  }
  const normalized = ((Math.trunc(minutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hours = Math.floor(normalized / 60);
  const mins = normalized % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

/**
 * Constructs a validated half-open `[startMinute, endMinute)` interval.
 * Supports overnight wrap (`endTime < startTime`) when `allowOvernight` is true (default).
 */
export function buildTimeInterval(
  startTime: string,
  endTime: string,
  options: { readonly allowOvernight?: boolean } = {}
): TimeInterval {
  const allowOvernight = options.allowOvernight ?? true;
  const startMinute = parseTimeToMinutes(startTime);
  const rawEndMinute = parseTimeToMinutes(endTime);

  if (startMinute === rawEndMinute) {
    throw new Error(`Zero-length time interval "${startTime}–${endTime}" is not allowed.`);
  }

  const isOvernight = rawEndMinute < startMinute;
  if (isOvernight && !allowOvernight) {
    throw new Error(
      `Overnight time interval "${startTime}–${endTime}" is disallowed in this context.`
    );
  }

  const endMinute = isOvernight ? rawEndMinute + MINUTES_PER_DAY : rawEndMinute;

  return {
    startTime: formatMinutesToTime(startMinute),
    endTime: formatMinutesToTime(rawEndMinute),
    startMinute,
    endMinute,
    durationMinutes: endMinute - startMinute,
    isOvernight,
  };
}

function segmentsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

function segmentsAdjacent(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aEnd === bStart || bEnd === aStart;
}

/**
 * Checks whether two half-open intervals overlap strictly (touching boundaries do NOT overlap).
 */
export function doIntervalsOverlap(a: TimeInterval, b: TimeInterval): boolean {
  return segmentsOverlap(a.startMinute, a.endMinute, b.startMinute, b.endMinute);
}

/**
 * Checks whether two intervals touch end-to-start with zero gap and zero overlap.
 */
export function areIntervalsAdjacent(a: TimeInterval, b: TimeInterval): boolean {
  return segmentsAdjacent(a.startMinute, a.endMinute, b.startMinute, b.endMinute);
}

/**
 * Returns non-negative minutes between two intervals (`0` if overlapping or adjacent).
 */
export function getIntervalGapMinutes(a: TimeInterval, b: TimeInterval): number {
  if (doIntervalsOverlap(a, b) || areIntervalsAdjacent(a, b)) {
    return 0;
  }
  return a.endMinute < b.startMinute ? b.startMinute - a.endMinute : a.startMinute - b.endMinute;
}

/* -------------------------------------------------------------------------- */
/* Timezone-Aware Instant & Date Range Primitives                             */
/* -------------------------------------------------------------------------- */

/**
 * Checks whether an IANA timezone identifier is supported by the runtime.
 */
export function isValidTimeZone(timeZone: string): boolean {
  const trimmed = timeZone.trim();
  if (!trimmed) {
    return false;
  }
  try {
    Intl.DateTimeFormat("en-US", { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

/**
 * Converts an ISO-8601 instant into deterministic local date, day-of-week, and `HH:MM`
 * within the specified IANA timezone.
 */
export function getZonedLocalDateTime(instantIso: string, timeZone: string): ZonedLocalDateTime {
  if (!isValidTimeZone(timeZone)) {
    throw new Error(`Invalid IANA timezone "${timeZone}".`);
  }
  const timestampMs = Date.parse(instantIso);
  if (Number.isNaN(timestampMs)) {
    throw new Error(`Invalid ISO timestamp "${instantIso}".`);
  }

  const date = new Date(timestampMs);
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const partMap = new Map<string, string>();
  for (const part of parts) {
    partMap.set(part.type, part.value);
  }

  const weekdayRaw = partMap.get("weekday") ?? "";
  const dayOfWeek = SHORT_WEEKDAY_TO_DAY[weekdayRaw];
  const year = partMap.get("year");
  const month = partMap.get("month");
  const day = partMap.get("day");
  const rawHour = partMap.get("hour");
  const minute = partMap.get("minute");

  if (!dayOfWeek || !year || !month || !day || !rawHour || !minute) {
    throw new Error(`Failed to resolve zoned date parts for "${instantIso}" in "${timeZone}".`);
  }

  // Some ICU builds emit "24" for midnight under hour12: false; normalize to "00".
  const normalizedHour = rawHour === "24" ? "00" : rawHour;
  const time = `${normalizedHour}:${minute}`;

  return {
    instantIso: date.toISOString(),
    timeZone,
    date: `${year}-${month}-${day}`,
    dayOfWeek,
    time,
    minutesFromMidnight: parseTimeToMinutes(time),
  };
}

/**
 * Deterministic UTC instant comparator (`< 0`, `0`, `> 0`).
 */
export function compareZonedInstants(aIso: string, bIso: string): number {
  const aMs = Date.parse(aIso);
  const bMs = Date.parse(bIso);
  if (Number.isNaN(aMs)) {
    throw new Error(`Invalid ISO timestamp "${aIso}".`);
  }
  if (Number.isNaN(bMs)) {
    throw new Error(`Invalid ISO timestamp "${bIso}".`);
  }
  if (aMs < bMs) {
    return -1;
  }
  if (aMs > bMs) {
    return 1;
  }
  return 0;
}

/**
 * Strictly parses a calendar date (`YYYY-MM-DD`) into integer UTC epoch days.
 * Rejects impossible dates such as `2026-02-30`.
 */
export function parseIsoDateToEpochDay(isoDate: string): number {
  const match = ISO_DATE_REGEX.exec(isoDate.trim());
  if (!match) {
    throw new Error(`Invalid ISO date "${isoDate}". Expected YYYY-MM-DD.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new Error(`Impossible calendar date "${isoDate}".`);
  }
  return Math.floor(utcMs / 86_400_000);
}

/**
 * Constructs an inclusive calendar date range `[startDate, endDate]`.
 */
export function buildDateRange(startDate: string, endDate: string): DateRange {
  const startEpochDay = parseIsoDateToEpochDay(startDate);
  const endEpochDay = parseIsoDateToEpochDay(endDate);

  if (endEpochDay < startEpochDay) {
    throw new Error(
      `Invalid date range "${startDate}..${endDate}": endDate cannot precede startDate.`
    );
  }

  return {
    startDate: startDate.trim(),
    endDate: endDate.trim(),
    startEpochDay,
    endEpochDay,
    dayCount: endEpochDay - startEpochDay + 1,
  };
}

export function doDateRangesOverlap(a: DateRange, b: DateRange): boolean {
  return a.startEpochDay <= b.endEpochDay && b.startEpochDay <= a.endEpochDay;
}

export function areDateRangesAdjacent(a: DateRange, b: DateRange): boolean {
  return a.endEpochDay + 1 === b.startEpochDay || b.endEpochDay + 1 === a.startEpochDay;
}

export function isDateInRange(isoDate: string, range: DateRange): boolean {
  const day = parseIsoDateToEpochDay(isoDate);
  return day >= range.startEpochDay && day <= range.endEpochDay;
}

/* -------------------------------------------------------------------------- */
/* Weekly TimeSlot Operations (Overnight & Week-Wrap Aware)                   */
/* -------------------------------------------------------------------------- */

/**
 * Converts a `TimeSlot` into normalized half-open segments in `[0, 10080)`.
 * Overnight slots spanning Sunday→Monday are cleanly split across the week boundary.
 */
export function slotToWeeklySegments(slot: TimeSlot): readonly WeeklySegment[] {
  const interval = buildTimeInterval(slot.startTime, slot.endTime, { allowOvernight: true });
  const base = DAY_OF_WEEK_INDEX[slot.day] * MINUTES_PER_DAY;
  const start = base + interval.startMinute;
  const end = base + interval.endMinute;

  if (end <= MINUTES_PER_WEEK) {
    return [{ startWeekMinute: start, endWeekMinute: end }];
  }

  // Overnight Sunday slot wraps into Monday morning
  return [
    { startWeekMinute: start, endWeekMinute: MINUTES_PER_WEEK },
    { startWeekMinute: 0, endWeekMinute: end - MINUTES_PER_WEEK },
  ];
}

export function getTimeSlotDurationMinutes(slot: TimeSlot): number {
  return buildTimeInterval(slot.startTime, slot.endTime, { allowOvernight: true }).durationMinutes;
}

/**
 * Returns true if two `TimeSlot`s overlap in weekly time (including overnight & SUN→MON wrap).
 */
export function doTimeSlotsOverlap(a: TimeSlot, b: TimeSlot): boolean {
  const segsA = slotToWeeklySegments(a);
  const segsB = slotToWeeklySegments(b);
  for (const sa of segsA) {
    for (const sb of segsB) {
      if (
        segmentsOverlap(sa.startWeekMinute, sa.endWeekMinute, sb.startWeekMinute, sb.endWeekMinute)
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Returns true if two non-overlapping `TimeSlot`s touch end-to-start (including overnight wrap).
 */
export function areTimeSlotsAdjacent(a: TimeSlot, b: TimeSlot): boolean {
  if (doTimeSlotsOverlap(a, b)) {
    return false;
  }
  const segsA = slotToWeeklySegments(a);
  const segsB = slotToWeeklySegments(b);
  for (const sa of segsA) {
    for (const sb of segsB) {
      if (
        segmentsAdjacent(sa.startWeekMinute, sa.endWeekMinute, sb.startWeekMinute, sb.endWeekMinute)
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Shortest minute gap between two weekly `TimeSlot`s on the circular week (`0` if overlapping or adjacent).
 */
export function getTimeSlotGapMinutes(a: TimeSlot, b: TimeSlot): number {
  if (doTimeSlotsOverlap(a, b) || areTimeSlotsAdjacent(a, b)) {
    return 0;
  }
  const segsA = slotToWeeklySegments(a);
  const segsB = slotToWeeklySegments(b);
  let minGap = MINUTES_PER_WEEK;

  for (const sa of segsA) {
    for (const sb of segsB) {
      const forward =
        sb.startWeekMinute >= sa.endWeekMinute
          ? sb.startWeekMinute - sa.endWeekMinute
          : sb.startWeekMinute + MINUTES_PER_WEEK - sa.endWeekMinute;
      const backward =
        sa.startWeekMinute >= sb.endWeekMinute
          ? sa.startWeekMinute - sb.endWeekMinute
          : sa.startWeekMinute + MINUTES_PER_WEEK - sb.endWeekMinute;
      const gap = Math.min(forward, backward);
      if (gap < minGap) {
        minGap = gap;
      }
    }
  }

  return minGap;
}

/**
 * Deterministic comparator ordering slots by day index, start minute, end minute, code, and ID.
 */
export function sortTimeSlotsDeterministically(slots: readonly TimeSlot[]): readonly TimeSlot[] {
  return [...slots].sort((a, b) => {
    const dayDiff = DAY_OF_WEEK_INDEX[a.day] - DAY_OF_WEEK_INDEX[b.day];
    if (dayDiff !== 0) {
      return dayDiff;
    }
    const intervalA = buildTimeInterval(a.startTime, a.endTime, { allowOvernight: true });
    const intervalB = buildTimeInterval(b.startTime, b.endTime, { allowOvernight: true });
    if (intervalA.startMinute !== intervalB.startMinute) {
      return intervalA.startMinute - intervalB.startMinute;
    }
    if (intervalA.endMinute !== intervalB.endMinute) {
      return intervalA.endMinute - intervalB.endMinute;
    }
    return a.code.localeCompare(b.code) || a.id.localeCompare(b.id);
  });
}

/**
 * Returns all unique overlapping pairs among the supplied time slots in deterministic order.
 */
export function findOverlappingSlotPairs(
  slots: readonly TimeSlot[]
): readonly (readonly [TimeSlot, TimeSlot])[] {
  const ordered = sortTimeSlotsDeterministically(slots);
  const pairs: [TimeSlot, TimeSlot][] = [];

  for (let i = 0; i < ordered.length; i += 1) {
    const slotA = ordered[i];
    if (!slotA) {
      continue;
    }
    for (let j = i + 1; j < ordered.length; j += 1) {
      const slotB = ordered[j];
      if (!slotB) {
        continue;
      }
      if (doTimeSlotsOverlap(slotA, slotB)) {
        pairs.push([slotA, slotB]);
      }
    }
  }

  return pairs;
}

/**
 * Counts the longest contiguous chain of back-to-back (adjacent) slots in a list.
 */
export function countConsecutiveSlotRun(slots: readonly TimeSlot[]): number {
  if (slots.length === 0) {
    return 0;
  }
  const ordered = sortTimeSlotsDeterministically(slots);
  let maxRun = 1;
  let currentRun = 1;

  for (let i = 1; i < ordered.length; i += 1) {
    const prev = ordered[i - 1];
    const curr = ordered[i];
    if (!prev || !curr) {
      continue;
    }
    if (areTimeSlotsAdjacent(prev, curr)) {
      currentRun += 1;
      if (currentRun > maxRun) {
        maxRun = currentRun;
      }
    } else if (!doTimeSlotsOverlap(prev, curr)) {
      currentRun = 1;
    }
  }

  return maxRun;
}

/**
 * Counts non-adjacent idle gaps between slots scheduled on the same day.
 */
export function countIdleGapsInDay(slots: readonly TimeSlot[]): number {
  if (slots.length <= 1) {
    return 0;
  }
  const byDay = new Map<DayOfWeek, TimeSlot[]>();
  for (const slot of slots) {
    const list = byDay.get(slot.day) ?? [];
    list.push(slot);
    byDay.set(slot.day, list);
  }

  let totalGaps = 0;
  for (const daySlots of byDay.values()) {
    const ordered = sortTimeSlotsDeterministically(daySlots);
    for (let i = 1; i < ordered.length; i += 1) {
      const prev = ordered[i - 1];
      const curr = ordered[i];
      if (!prev || !curr) {
        continue;
      }
      if (!doTimeSlotsOverlap(prev, curr) && !areTimeSlotsAdjacent(prev, curr)) {
        totalGaps += 1;
      }
    }
  }
  return totalGaps;
}

/* -------------------------------------------------------------------------- */
/* Availability Window Primitives                                             */
/* -------------------------------------------------------------------------- */

/**
 * Returns true if the supplied `TimeSlot` is explicitly allowed by the availability windows.
 */
export function isSlotInAvailabilityWindows(
  slot: TimeSlot,
  windows: readonly AvailabilityWindow[]
): boolean {
  for (const window of windows) {
    if (window.day === slot.day && window.slotIds.includes(slot.id)) {
      return true;
    }
  }
  return false;
}

/**
 * Computes the deterministic intersection of two availability window lists.
 */
export function intersectAvailabilityWindows(
  a: readonly AvailabilityWindow[],
  b: readonly AvailabilityWindow[]
): readonly AvailabilityWindow[] {
  const mapA = new Map<DayOfWeek, Set<Uuid>>();
  for (const window of a) {
    const set = mapA.get(window.day) ?? new Set<Uuid>();
    for (const slotId of window.slotIds) {
      set.add(slotId);
    }
    mapA.set(window.day, set);
  }

  const mapB = new Map<DayOfWeek, Set<Uuid>>();
  for (const window of b) {
    const set = mapB.get(window.day) ?? new Set<Uuid>();
    for (const slotId of window.slotIds) {
      set.add(slotId);
    }
    mapB.set(window.day, set);
  }

  const result: AvailabilityWindow[] = [];
  for (const day of DAYS_OF_WEEK) {
    const setA = mapA.get(day);
    const setB = mapB.get(day);
    if (!setA || !setB) {
      continue;
    }
    const common: Uuid[] = [];
    for (const slotId of setA) {
      if (setB.has(slotId)) {
        common.push(slotId);
      }
    }
    if (common.length > 0) {
      common.sort();
      result.push({ day, slotIds: common });
    }
  }

  return result;
}

/* -------------------------------------------------------------------------- */
/* Room & Resource Primitives                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Normalizes a resource or capability token for case/whitespace-insensitive matching.
 */
export function normalizeResourceKey(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Builds a deterministic composite key for `(roomId, slotId)` occupancy checks.
 */
export function makeRoomSlotKey(roomId: Uuid, slotId: Uuid): string {
  return `${roomId}::${slotId}`;
}

/**
 * Verifies whether a room provides all required capabilities.
 */
export function hasRequiredCapabilities(
  room: RoomResource,
  requiredCapabilities: readonly string[]
): CapabilityCheckResult {
  const available = new Set(room.capabilities.map(normalizeResourceKey));
  const missing: string[] = [];

  for (const cap of requiredCapabilities) {
    const key = normalizeResourceKey(cap);
    if (key && !available.has(key)) {
      missing.push(cap);
    }
  }

  missing.sort((a, b) => a.localeCompare(b));
  return {
    satisfied: missing.length === 0,
    missing,
  };
}

/**
 * Evaluates whether a room satisfies both capacity and capability requirements.
 */
export function canRoomHost(
  room: RoomResource,
  requiredCapacity: number,
  requiredCapabilities: readonly string[] = []
): RoomFitResult {
  const capacityOk = room.capacity >= requiredCapacity;
  const capabilityCheck = hasRequiredCapabilities(room, requiredCapabilities);

  return {
    compatible: capacityOk && capabilityCheck.satisfied,
    roomId: room.id,
    capacityDelta: room.capacity - requiredCapacity,
    capacityOk,
    missingCapabilities: capabilityCheck.missing,
  };
}

/**
 * Deterministically orders rooms by ascending capacity (best-fit), then code, then ID.
 */
export function sortRoomsDeterministically(
  rooms: readonly RoomResource[]
): readonly RoomResource[] {
  return [...rooms].sort((a, b) => {
    if (a.capacity !== b.capacity) {
      return a.capacity - b.capacity;
    }
    return a.code.localeCompare(b.code) || a.id.localeCompare(b.id);
  });
}

/**
 * Returns all rooms meeting capacity and capability requirements in deterministic best-fit order.
 */
export function findCompatibleRooms(
  rooms: readonly RoomResource[],
  requiredCapacity: number,
  requiredCapabilities: readonly string[] = []
): readonly RoomResource[] {
  return sortRoomsDeterministically(rooms).filter(
    (room) => canRoomHost(room, requiredCapacity, requiredCapabilities).compatible
  );
}
