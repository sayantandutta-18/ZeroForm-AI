import assert from "node:assert/strict";
import test from "node:test";
import {
  areDateRangesAdjacent,
  areIntervalsAdjacent,
  areTimeSlotsAdjacent,
  buildDateRange,
  buildTimeInterval,
  canRoomHost,
  compareZonedInstants,
  countConsecutiveSlotRun,
  countIdleGapsInDay,
  doDateRangesOverlap,
  doIntervalsOverlap,
  doTimeSlotsOverlap,
  findCompatibleRooms,
  findOverlappingSlotPairs,
  formatMinutesToTime,
  getIntervalGapMinutes,
  getTimeSlotDurationMinutes,
  getTimeSlotGapMinutes,
  getZonedLocalDateTime,
  intersectAvailabilityWindows,
  isDateInRange,
  isSlotInAvailabilityWindows,
  isValidTimeZone,
  makeRoomSlotKey,
  parseIsoDateToEpochDay,
  parseTimeToMinutes,
  slotToWeeklySegments,
  sortTimeSlotsDeterministically,
} from "../src/server/solver/index.ts";
import type { AvailabilityWindow, RoomResource, TimeSlot } from "../src/types/index.ts";

function makeSlot(
  id: string,
  day: TimeSlot["day"],
  startTime: string,
  endTime: string,
  code = id
): TimeSlot {
  return {
    id,
    code,
    day,
    startTime,
    endTime,
    label: `${day} ${startTime}-${endTime}`,
  };
}

test("CP-52 parses and formats 24-hour times and rejects invalid or zero-length intervals", () => {
  assert.equal(parseTimeToMinutes("00:00"), 0);
  assert.equal(parseTimeToMinutes("09:30"), 570);
  assert.equal(parseTimeToMinutes("23:59"), 1439);
  assert.equal(formatMinutesToTime(570), "09:30");
  assert.equal(formatMinutesToTime(1440), "00:00");
  assert.equal(formatMinutesToTime(-60), "23:00");

  assert.throws(() => parseTimeToMinutes("24:00"), /Invalid 24-hour time/);
  assert.throws(() => parseTimeToMinutes("9:30"), /Invalid 24-hour time/);
  assert.throws(() => parseTimeToMinutes("12:60"), /Invalid 24-hour time/);
  assert.throws(() => buildTimeInterval("10:00", "10:00"), /Zero-length/);
  assert.throws(
    () => buildTimeInterval("22:00", "02:00", { allowOvernight: false }),
    /Overnight time interval/
  );
});

test("CP-52 distinguishes strict overlap, boundary adjacency, gaps, and overnight intervals", () => {
  const morning = buildTimeInterval("09:00", "10:00");
  const nextHour = buildTimeInterval("10:00", "11:00");
  const overlapping = buildTimeInterval("09:30", "10:30");
  const afternoon = buildTimeInterval("13:00", "14:00");
  const overnight = buildTimeInterval("22:00", "02:00");
  const lateNight = buildTimeInterval("23:00", "23:45");

  // Adjacency is NOT overlap
  assert.equal(doIntervalsOverlap(morning, nextHour), false);
  assert.equal(areIntervalsAdjacent(morning, nextHour), true);
  assert.equal(getIntervalGapMinutes(morning, nextHour), 0);

  // Strict overlap
  assert.equal(doIntervalsOverlap(morning, overlapping), true);
  assert.equal(areIntervalsAdjacent(morning, overlapping), false);
  assert.equal(getIntervalGapMinutes(morning, overlapping), 0);

  // Disjoint gap
  assert.equal(doIntervalsOverlap(morning, afternoon), false);
  assert.equal(areIntervalsAdjacent(morning, afternoon), false);
  assert.equal(getIntervalGapMinutes(morning, afternoon), 180);

  // Overnight interval checks
  assert.equal(overnight.isOvernight, true);
  assert.equal(overnight.durationMinutes, 240);
  assert.equal(doIntervalsOverlap(overnight, lateNight), true);
  assert.equal(doIntervalsOverlap(overnight, morning), false);
});

test("CP-52 handles weekly TimeSlot overlap, adjacency, and SUN->MON overnight wrap", () => {
  const sunNight = makeSlot("slot-sun", "SUN", "23:00", "01:00", "SUN-N");
  const monEarly = makeSlot("slot-mon-early", "MON", "00:30", "02:00", "MON-E");
  const monAdjacent = makeSlot("slot-mon-adj", "MON", "01:00", "02:00", "MON-A");
  const monLater = makeSlot("slot-mon-late", "MON", "09:00", "10:00", "MON-L");

  // Sunday overnight wraps into 2 segments across week boundary
  const segments = slotToWeeklySegments(sunNight);
  assert.equal(segments.length, 2);
  assert.equal(getTimeSlotDurationMinutes(sunNight), 120);

  // SUN 23:00-01:00 overlaps MON 00:30-02:00
  assert.equal(doTimeSlotsOverlap(sunNight, monEarly), true);
  assert.equal(areTimeSlotsAdjacent(sunNight, monEarly), false);
  assert.equal(getTimeSlotGapMinutes(sunNight, monEarly), 0);

  // SUN 23:00-01:00 is strictly adjacent to MON 01:00-02:00
  assert.equal(doTimeSlotsOverlap(sunNight, monAdjacent), false);
  assert.equal(areTimeSlotsAdjacent(sunNight, monAdjacent), true);
  assert.equal(getTimeSlotGapMinutes(sunNight, monAdjacent), 0);

  // Gap between MON 01:00-02:00 and MON 09:00-10:00 is 420 minutes
  assert.equal(getTimeSlotGapMinutes(monAdjacent, monLater), 420);

  // Find overlapping pairs deterministically
  const pairs = findOverlappingSlotPairs([monLater, monEarly, sunNight, monAdjacent]);
  assert.equal(pairs.length, 2);
  assert.deepEqual(
    pairs.map(([a, b]) => [a.code, b.code]),
    [
      ["MON-E", "MON-A"],
      ["MON-E", "SUN-N"],
    ]
  );
});

test("CP-52 sorts slots deterministically and counts consecutive runs and idle gaps", () => {
  const s1 = makeSlot("1", "MON", "09:00", "10:00");
  const s2 = makeSlot("2", "MON", "10:00", "11:00");
  const s3 = makeSlot("3", "MON", "11:00", "12:00");
  const s4 = makeSlot("4", "MON", "14:00", "15:00");
  const s5 = makeSlot("5", "TUE", "09:00", "10:00");

  const sorted = sortTimeSlotsDeterministically([s5, s4, s2, s3, s1]);
  assert.deepEqual(
    sorted.map((s) => s.id),
    ["1", "2", "3", "4", "5"]
  );
  assert.equal(countConsecutiveSlotRun([s4, s2, s1, s3]), 3);
  assert.equal(countIdleGapsInDay([s1, s2, s3, s4, s5]), 1);
  assert.equal(countConsecutiveSlotRun([]), 0);
});

test("CP-52 performs timezone-aware instant conversion and date range checks", () => {
  assert.equal(isValidTimeZone("UTC"), true);
  assert.equal(isValidTimeZone("Asia/Kolkata"), true);
  assert.equal(isValidTimeZone("Invalid/Zone"), false);

  // 2026-12-20T19:30:00Z is 2026-12-21 01:00 IST (MON)
  const utc = getZonedLocalDateTime("2026-12-20T19:30:00.000Z", "UTC");
  const ist = getZonedLocalDateTime("2026-12-20T19:30:00.000Z", "Asia/Kolkata");
  assert.equal(utc.date, "2026-12-20");
  assert.equal(utc.time, "19:30");
  assert.equal(ist.date, "2026-12-21");
  assert.equal(ist.time, "01:00");
  assert.equal(ist.dayOfWeek, "MON");

  assert.equal(compareZonedInstants("2026-12-20T19:30:00Z", "2026-12-21T01:00:00+05:30"), 0);
  assert.equal(compareZonedInstants("2026-12-20T10:00:00Z", "2026-12-20T11:00:00Z"), -1);

  assert.throws(() => parseIsoDateToEpochDay("2026-02-30"), /Impossible calendar date/);
  assert.throws(() => buildDateRange("2026-12-25", "2026-12-20"), /cannot precede/);

  const rangeA = buildDateRange("2026-12-01", "2026-12-10");
  const rangeB = buildDateRange("2026-12-11", "2026-12-20");
  const rangeC = buildDateRange("2026-12-10", "2026-12-15");

  assert.equal(rangeA.dayCount, 10);
  assert.equal(doDateRangesOverlap(rangeA, rangeB), false);
  assert.equal(areDateRangesAdjacent(rangeA, rangeB), true);
  assert.equal(doDateRangesOverlap(rangeA, rangeC), true);
  assert.equal(isDateInRange("2026-12-10", rangeA), true);
  assert.equal(isDateInRange("2026-12-11", rangeA), false);
});

test("CP-52 checks availability window membership and deterministic intersection", () => {
  const s1 = makeSlot("11111111-1111-4111-8111-111111111111", "MON", "09:00", "10:00");
  const s2 = makeSlot("22222222-2222-4222-8222-222222222222", "MON", "10:00", "11:00");
  const s3 = makeSlot("33333333-3333-4333-8333-333333333333", "TUE", "09:00", "10:00");

  const windowsA: AvailabilityWindow[] = [
    { day: "MON", slotIds: [s1.id, s2.id] },
    { day: "TUE", slotIds: [s3.id] },
  ];
  const windowsB: AvailabilityWindow[] = [{ day: "MON", slotIds: [s2.id] }];

  assert.equal(isSlotInAvailabilityWindows(s1, windowsA), true);
  assert.equal(isSlotInAvailabilityWindows(s3, windowsB), false);

  const overlap = intersectAvailabilityWindows(windowsA, windowsB);
  assert.deepEqual(overlap, [{ day: "MON", slotIds: [s2.id] }]);
});

test("CP-52 evaluates room capacity, capabilities, and best-fit deterministic ordering", () => {
  const rooms: RoomResource[] = [
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3",
      code: "AUD-1",
      name: "Auditorium",
      capacity: 200,
      capabilities: ["Projector", "Audio"],
    },
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
      code: "LAB-1",
      name: "CS Lab 1",
      capacity: 40,
      capabilities: ["Lab", "Projector"],
    },
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
      code: "LH-2",
      name: "Lecture Hall 2",
      capacity: 60,
      capabilities: ["projector", "whiteboard"],
    },
  ];

  const labRoom = rooms[1];
  assert.ok(labRoom);
  const fitLab = canRoomHost(labRoom, 35, ["  lab ", "PROJECTOR"]);
  assert.equal(fitLab.compatible, true);
  assert.equal(fitLab.capacityDelta, 5);

  const fitFail = canRoomHost(labRoom, 50, ["lab", "chemistry"]);
  assert.equal(fitFail.compatible, false);
  assert.equal(fitFail.capacityOk, false);
  assert.deepEqual(fitFail.missingCapabilities, ["chemistry"]);

  const compatible = findCompatibleRooms(rooms, 35, ["projector"]);
  assert.deepEqual(
    compatible.map((r) => r.code),
    ["LAB-1", "LH-2", "AUD-1"]
  );
  assert.equal(makeRoomSlotKey(labRoom.id, "s1"), `${labRoom.id}::s1`);
});
