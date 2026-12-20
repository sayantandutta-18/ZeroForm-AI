/**
 * Deterministic CSV field normalization rules for dates, times, timezones, IDs,
 * room/seat labels, days-of-week, and empty placeholders (CP-42).
 * Always preserves verbatim `rawPayload` values while producing normalized fields,
 * traceable `NormalizationWarning` records, and explicit row errors.
 */

import type { NormalizationWarning, SourceReference } from "@/types";
import {
  formatMinutesToTime,
  getZonedLocalDateTime,
  isValidTimeZone,
  parseIsoDateToEpochDay,
  parseTimeToMinutes,
} from "../solver/index.ts";

export interface CsvNormalizationError {
  rowNumber: number;
  field: string;
  code: string;
  rawValue: string;
  message: string;
}

export interface NormalizedCsvRowResult {
  rawPayload: Record<string, string>;
  normalizedPayload: Record<string, string>;
  warnings: NormalizationWarning[];
  errors: CsvNormalizationError[];
}

const EMPTY_PLACEHOLDERS = new Set(["na", "n/a", "none", "null", "nil", "-", "--", "tbd", "unset"]);

const CODE_ID_FIELDS = new Set([
  "code",
  "course_code",
  "department_code",
  "student_number",
  "candidate_number",
  "faculty_code",
  "slot_code",
  "session_code",
  "class_group",
]);

const ROOM_CODE_FIELDS = new Set(["room", "room_code", "room_label", "hall", "hall_code"]);
const SEAT_LABEL_FIELDS = new Set(["seat", "seat_label"]);
const DAY_FIELDS = new Set(["day", "day_of_week", "weekday"]);
const DATE_FIELDS = new Set(["date", "exam_date", "start_date", "end_date"]);
const TIME_FIELDS = new Set(["time", "start_time", "end_time", "start", "end", "slot_time"]);
const TIMEZONE_FIELDS = new Set(["timezone", "time_zone", "tz"]);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const DAY_ALIASES: Readonly<Record<string, string>> = {
  mon: "MON",
  monday: "MON",
  tue: "TUE",
  tues: "TUE",
  tuesday: "TUE",
  wed: "WED",
  wednesday: "WED",
  thu: "THU",
  thur: "THU",
  thurs: "THU",
  thursday: "THU",
  fri: "FRI",
  friday: "FRI",
  sat: "SAT",
  saturday: "SAT",
  sun: "SUN",
  sunday: "SUN",
};

const MONTH_ABBR: Readonly<Record<string, string>> = {
  jan: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  may: "05",
  jun: "06",
  jul: "07",
  aug: "08",
  sep: "09",
  sept: "09",
  oct: "10",
  nov: "11",
  dec: "12",
};

function isUuidField(field: string): boolean {
  return field === "id" || field.endsWith("_id");
}

function normalizeIdentifierCode(raw: string): string {
  return raw
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .toUpperCase();
}

function normalizeRoomCode(raw: string): string {
  const withoutPrefix = raw.trim().replace(/^room[\s:_-]+/i, "");
  return withoutPrefix
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .toUpperCase();
}

function normalizeSeatLabel(raw: string): string {
  const compact = raw
    .trim()
    .replace(/[\s_-]+/g, "")
    .toUpperCase();
  const gridMatch = /^R0*(\d+)C0*(\d+)$/.exec(compact);
  if (gridMatch) {
    return `R${gridMatch[1]}C${gridMatch[2]}`;
  }
  return raw.trim().replace(/\s+/g, " ").toUpperCase();
}

function parseCalendarDate(
  raw: string,
  targetTimeZone: string
): { value: string; tzConverted: boolean } | null {
  const trimmed = raw.trim();

  // ISO instant with time/offset -> convert into target timezone
  if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) {
    try {
      const local = getZonedLocalDateTime(trimmed, targetTimeZone);
      return { value: local.date, tzConverted: true };
    } catch {
      return null;
    }
  }

  // YYYY-MM-DD or YYYY/MM/DD
  const ymdMatch = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(trimmed);
  if (ymdMatch) {
    const candidate = `${ymdMatch[1]}-${ymdMatch[2]!.padStart(2, "0")}-${ymdMatch[3]!.padStart(2, "0")}`;
    try {
      parseIsoDateToEpochDay(candidate);
      return { value: candidate, tzConverted: false };
    } catch {
      return null;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY (require DD > 12 or explicit DD-MM-YYYY so MM/DD isn't silently flipped)
  const dmyMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const first = Number(dmyMatch[1]);
    const second = Number(dmyMatch[2]);
    if (first > 12 || second <= 12) {
      const candidate = `${dmyMatch[3]}-${String(second).padStart(2, "0")}-${String(first).padStart(2, "0")}`;
      try {
        parseIsoDateToEpochDay(candidate);
        return { value: candidate, tzConverted: false };
      } catch {
        return null;
      }
    }
  }

  // DD-MMM-YYYY (e.g. 23-Dec-2026)
  const dMonYMatch = /^(\d{1,2})[\s-]([a-zA-Z]{3,4})[\s-](\d{4})$/.exec(trimmed);
  if (dMonYMatch) {
    const month = MONTH_ABBR[dMonYMatch[2]!.toLowerCase()];
    if (!month) return null;
    const candidate = `${dMonYMatch[3]}-${month}-${dMonYMatch[1]!.padStart(2, "0")}`;
    try {
      parseIsoDateToEpochDay(candidate);
      return { value: candidate, tzConverted: false };
    } catch {
      return null;
    }
  }

  return null;
}

function parseTimeString(
  raw: string,
  targetTimeZone: string
): { value: string; tzConverted: boolean } | null {
  const trimmed = raw.trim();

  // ISO datetime (e.g. 2026-12-23T09:30:00Z or 2026-12-23T14:00:00+05:30)
  if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) {
    try {
      const local = getZonedLocalDateTime(trimmed, targetTimeZone);
      return { value: local.time, tzConverted: true };
    } catch {
      return null;
    }
  }

  // 12-hour AM/PM (e.g. 9:30 AM, 09:30:00 pm, 12:00 AM)
  const ampmMatch = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)$/i.exec(trimmed);
  if (ampmMatch) {
    let hours = Number(ampmMatch[1]);
    const mins = Number(ampmMatch[2]);
    const secs = ampmMatch[3] ? Number(ampmMatch[3]) : 0;
    const meridiem = ampmMatch[4]!.toLowerCase();
    if (hours < 1 || hours > 12 || mins < 0 || mins > 59 || secs < 0 || secs > 59) {
      return null;
    }
    if (meridiem === "am") {
      hours = hours === 12 ? 0 : hours;
    } else if (hours !== 12) {
      hours += 12;
    }
    return { value: formatMinutesToTime(hours * 60 + mins), tzConverted: false };
  }

  // 24-hour H:MM or HH:MM or HH:MM:SS
  const hmsMatch = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed);
  if (hmsMatch) {
    const padded = `${hmsMatch[1]!.padStart(2, "0")}:${hmsMatch[2]}`;
    const secs = hmsMatch[3] ? Number(hmsMatch[3]) : 0;
    if (secs < 0 || secs > 59) return null;
    try {
      parseTimeToMinutes(padded);
      return { value: padded, tzConverted: false };
    } catch {
      return null;
    }
  }

  // Compact 4-digit HHMM (e.g. 0930, 1445)
  const compactMatch = /^([01]\d|2[0-3])([0-5]\d)$/.exec(trimmed);
  if (compactMatch) {
    return { value: `${compactMatch[1]}:${compactMatch[2]}`, tzConverted: false };
  }

  return null;
}

export function normalizeCsvRow(params: {
  rawHeaders: readonly string[];
  normalizedHeaders: readonly string[];
  cells: readonly string[];
  rowNumber: number;
  sourceRef: SourceReference;
  defaultTimeZone?: string;
}): NormalizedCsvRowResult {
  const { rawHeaders, normalizedHeaders, cells, rowNumber, sourceRef } = params;
  const rawPayload: Record<string, string> = {};
  const normalizedPayload: Record<string, string> = {};
  const warnings: NormalizationWarning[] = [];
  const errors: CsvNormalizationError[] = [];

  rawHeaders.forEach((rawHeader, colIdx) => {
    const value = cells[colIdx] ?? "";
    const normKey = normalizedHeaders[colIdx] ?? rawHeader;
    rawPayload[rawHeader] = value;
    normalizedPayload[normKey] = value.trim();
  });

  // Resolve target timezone for this row first
  let rowTimeZone = params.defaultTimeZone ?? "UTC";
  for (const tzField of TIMEZONE_FIELDS) {
    const rawTz = normalizedPayload[tzField];
    if (rawTz !== undefined && rawTz.length > 0 && !EMPTY_PLACEHOLDERS.has(rawTz.toLowerCase())) {
      if (!isValidTimeZone(rawTz)) {
        errors.push({
          rowNumber,
          field: tzField,
          code: "INVALID_TIMEZONE",
          rawValue: rawTz,
          message: `Row ${rowNumber}: unrecognized IANA timezone "${rawTz}".`,
        });
      } else {
        rowTimeZone = rawTz;
      }
      break;
    }
  }

  for (const field of normalizedHeaders) {
    const current = normalizedPayload[field] ?? "";
    if (current.length === 0) {
      continue;
    }

    if (EMPTY_PLACEHOLDERS.has(current.toLowerCase())) {
      normalizedPayload[field] = "";
      warnings.push({
        code: "EMPTY_VALUE_NORMALIZED",
        field,
        rawValue: current,
        normalizedValue: "",
        message: `Normalized empty placeholder "${current}" in "${field}" to empty string.`,
        sourceRef,
      });
      continue;
    }

    if (isUuidField(field)) {
      const lowered = current.toLowerCase();
      if (!UUID_REGEX.test(lowered)) {
        errors.push({
          rowNumber,
          field,
          code: "INVALID_UUID",
          rawValue: current,
          message: `Row ${rowNumber}: field "${field}" ("${current}") is not a valid UUID.`,
        });
      } else {
        normalizedPayload[field] = lowered;
        if (lowered !== current) {
          warnings.push({
            code: "ID_NORMALIZED",
            field,
            rawValue: current,
            normalizedValue: lowered,
            message: `Lowercased UUID in "${field}".`,
            sourceRef,
          });
        }
      }
      continue;
    }

    if (CODE_ID_FIELDS.has(field)) {
      const normalized = normalizeIdentifierCode(current);
      normalizedPayload[field] = normalized;
      if (normalized !== current) {
        warnings.push({
          code: "ID_NORMALIZED",
          field,
          rawValue: current,
          normalizedValue: normalized,
          message: `Normalized identifier "${current}" to "${normalized}".`,
          sourceRef,
        });
      }
      continue;
    }

    if (ROOM_CODE_FIELDS.has(field)) {
      const normalized = normalizeRoomCode(current);
      normalizedPayload[field] = normalized;
      if (normalized !== current) {
        warnings.push({
          code: "ROOM_LABEL_NORMALIZED",
          field,
          rawValue: current,
          normalizedValue: normalized,
          message: `Normalized room label "${current}" to "${normalized}".`,
          sourceRef,
        });
      }
      continue;
    }

    if (SEAT_LABEL_FIELDS.has(field)) {
      const normalized = normalizeSeatLabel(current);
      normalizedPayload[field] = normalized;
      if (normalized !== current) {
        warnings.push({
          code: "ROOM_LABEL_NORMALIZED",
          field,
          rawValue: current,
          normalizedValue: normalized,
          message: `Normalized seat label "${current}" to "${normalized}".`,
          sourceRef,
        });
      }
      continue;
    }

    if (DAY_FIELDS.has(field)) {
      const cleanedKey = current.replace(/\./g, "").toLowerCase();
      const normalized = DAY_ALIASES[cleanedKey];
      if (!normalized) {
        errors.push({
          rowNumber,
          field,
          code: "INVALID_DAY_OF_WEEK",
          rawValue: current,
          message: `Row ${rowNumber}: unrecognized weekday "${current}" in "${field}".`,
        });
      } else {
        normalizedPayload[field] = normalized;
        if (normalized !== current) {
          warnings.push({
            code: "DAY_NORMALIZED",
            field,
            rawValue: current,
            normalizedValue: normalized,
            message: `Normalized day "${current}" to "${normalized}".`,
            sourceRef,
          });
        }
      }
      continue;
    }

    if (DATE_FIELDS.has(field)) {
      const parsed = parseCalendarDate(current, rowTimeZone);
      if (!parsed) {
        errors.push({
          rowNumber,
          field,
          code: "INVALID_DATE",
          rawValue: current,
          message: `Row ${rowNumber}: invalid calendar date "${current}" in "${field}".`,
        });
      } else {
        normalizedPayload[field] = parsed.value;
        if (parsed.value !== current) {
          warnings.push({
            code: parsed.tzConverted ? "TIMEZONE_CONVERTED" : "DATE_NORMALIZED",
            field,
            rawValue: current,
            normalizedValue: parsed.value,
            message: parsed.tzConverted
              ? `Converted timestamp "${current}" to "${parsed.value}" (${rowTimeZone}).`
              : `Normalized date "${current}" to ISO "${parsed.value}".`,
            sourceRef,
          });
        }
      }
      continue;
    }

    if (TIME_FIELDS.has(field)) {
      const parsed = parseTimeString(current, rowTimeZone);
      if (!parsed) {
        errors.push({
          rowNumber,
          field,
          code: "INVALID_TIME_FORMAT",
          rawValue: current,
          message: `Row ${rowNumber}: invalid time "${current}" in "${field}".`,
        });
      } else {
        normalizedPayload[field] = parsed.value;
        if (parsed.value !== current) {
          warnings.push({
            code: parsed.tzConverted ? "TIMEZONE_CONVERTED" : "TIME_NORMALIZED",
            field,
            rawValue: current,
            normalizedValue: parsed.value,
            message: parsed.tzConverted
              ? `Converted time "${current}" to "${parsed.value}" in timezone "${rowTimeZone}".`
              : `Normalized time "${current}" to 24h "${parsed.value}".`,
            sourceRef,
          });
        }
      }
    }
  }

  // Cross-field start_time < end_time sanity check when both are normalized cleanly
  const startRaw = normalizedPayload.start_time;
  const endRaw = normalizedPayload.end_time;
  if (
    startRaw &&
    endRaw &&
    !errors.some((e) => e.field === "start_time" || e.field === "end_time")
  ) {
    try {
      if (parseTimeToMinutes(startRaw) >= parseTimeToMinutes(endRaw)) {
        errors.push({
          rowNumber,
          field: "end_time",
          code: "INVALID_TIME_RANGE",
          rawValue: endRaw,
          message: `Row ${rowNumber}: end_time "${endRaw}" must be later than start_time "${startRaw}".`,
        });
      }
    } catch {
      // Handled by per-field time parser
    }
  }

  return { rawPayload, normalizedPayload, warnings, errors };
}
