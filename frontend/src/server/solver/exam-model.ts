/**
 * Exam Seating Arrangement normalized domain model, seat/candidate uniqueness
 * checks, capacity boundaries, adjacency helpers, and synthetic fixtures (CP-56).
 *
 * Pure module: reuses canonical types from `@/types` without modifying or redefining them.
 */

import type {
  ExamCandidate,
  ExamRoom,
  ExamSeat,
  ExamSeatingInputPayload,
  ExamSeatingPolicy,
  ExamSession,
  Uuid,
} from "@/types";
import { deterministicUuid } from "./constraints.ts";

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export type ExamModelIssueCode =
  | "EMPTY_CANDIDATES"
  | "EMPTY_ROOMS"
  | "DUPLICATE_CANDIDATE_ID"
  | "DUPLICATE_CANDIDATE_NUMBER"
  | "DUPLICATE_ROOM_ID"
  | "DUPLICATE_SEAT_ID"
  | "DUPLICATE_SEAT_COORDINATE"
  | "SEAT_ROOM_MISMATCH"
  | "SEAT_OUT_OF_BOUNDS"
  | "INSUFFICIENT_USABLE_SEATS"
  | "INSUFFICIENT_ACCESSIBLE_SEATS"
  | "INVALID_SEAT_GAP";

export interface ExamModelIssue {
  readonly code: ExamModelIssueCode;
  readonly message: string;
  readonly entityRefs: readonly Uuid[];
}

export interface ExamRoomSummary {
  readonly roomId: Uuid;
  readonly roomCode: string;
  readonly totalSeats: number;
  readonly blockedSeats: number;
  readonly usableSeats: number;
  readonly accessibleSeats: number;
}

export interface ExamSeatingModel {
  readonly session: ExamSession;
  readonly policy: ExamSeatingPolicy;
  readonly candidates: readonly ExamCandidate[];
  readonly eligibleCandidates: readonly ExamCandidate[];
  readonly excludedCandidates: readonly ExamCandidate[];
  readonly rooms: readonly ExamRoom[];
  readonly seats: readonly ExamSeat[];
  readonly usableSeats: readonly ExamSeat[];
  readonly candidateById: ReadonlyMap<Uuid, ExamCandidate>;
  readonly roomById: ReadonlyMap<Uuid, ExamRoom>;
  readonly seatById: ReadonlyMap<Uuid, ExamSeat>;
  readonly seatsByRoomId: ReadonlyMap<Uuid, readonly ExamSeat[]>;
  readonly roomSummaries: readonly ExamRoomSummary[];
  readonly totalUsableSeats: number;
  readonly totalAccessibleUsableSeats: number;
  readonly accessibleRequiredCount: number;
}

export interface ExamModelValidationResult {
  readonly isValid: boolean;
  readonly issues: readonly ExamModelIssue[];
}

/* -------------------------------------------------------------------------- */
/* Coordinate & Adjacency Helpers                                             */
/* -------------------------------------------------------------------------- */

export function makeSeatCoordinateKey(roomId: Uuid, row: number, column: number): string {
  return `${roomId}::r${row}:c${column}`;
}

export function isSeatUsable(seat: ExamSeat): boolean {
  return !seat.isBlocked;
}

/**
 * Returns true if two seats in the same room are orthogonally adjacent (Manhattan distance === 1).
 */
export function areSeatsOrthogonallyAdjacent(a: ExamSeat, b: ExamSeat): boolean {
  if (a.roomId !== b.roomId || a.id === b.id) {
    return false;
  }
  const dr = Math.abs(a.row - b.row);
  const dc = Math.abs(a.column - b.column);
  return dr + dc === 1;
}

/**
 * Returns true if two seats in the same room violate a configured `minimumSeatGap`.
 * Gap of `0` allows adjacent seating; gap `k` requires at least `k` empty seats between
 * occupied positions in the same row (i.e. `|colA - colB| > k`).
 */
export function doesSeatPairViolateGap(a: ExamSeat, b: ExamSeat, minimumSeatGap: number): boolean {
  if (minimumSeatGap <= 0 || a.roomId !== b.roomId || a.id === b.id) {
    return false;
  }
  return a.row === b.row && Math.abs(a.column - b.column) <= minimumSeatGap;
}

/* -------------------------------------------------------------------------- */
/* Model Builder & Validation                                                 */
/* -------------------------------------------------------------------------- */

export function buildExamSeatingModel(input: ExamSeatingInputPayload): ExamSeatingModel {
  const candidates = [...input.candidates].sort(
    (a, b) => a.candidateNumber.localeCompare(b.candidateNumber) || a.id.localeCompare(b.id)
  );
  const eligibleCandidates = candidates.filter((c) => !c.isExcluded);
  const excludedCandidates = candidates.filter((c) => c.isExcluded === true);

  const rooms = [...input.rooms].sort(
    (a, b) => a.code.localeCompare(b.code) || a.id.localeCompare(b.id)
  );

  const candidateById = new Map<Uuid, ExamCandidate>();
  for (const candidate of candidates) {
    candidateById.set(candidate.id, candidate);
  }

  const roomById = new Map<Uuid, ExamRoom>();
  const seatById = new Map<Uuid, ExamSeat>();
  const seatsByRoomId = new Map<Uuid, readonly ExamSeat[]>();
  const allSeats: ExamSeat[] = [];
  const usableSeats: ExamSeat[] = [];
  const roomSummaries: ExamRoomSummary[] = [];

  let totalUsableSeats = 0;
  let totalAccessibleUsableSeats = 0;

  for (const room of rooms) {
    roomById.set(room.id, room);
    const orderedSeats = [...room.seats].sort(
      (a, b) => a.row - b.row || a.column - b.column || a.label.localeCompare(b.label)
    );
    seatsByRoomId.set(room.id, orderedSeats);

    let blockedSeats = 0;
    let roomUsable = 0;
    let roomAccessible = 0;

    for (const seat of orderedSeats) {
      allSeats.push(seat);
      seatById.set(seat.id, seat);
      if (seat.isBlocked) {
        blockedSeats += 1;
      } else {
        usableSeats.push(seat);
        roomUsable += 1;
        totalUsableSeats += 1;
        if (seat.isAccessible) {
          roomAccessible += 1;
          totalAccessibleUsableSeats += 1;
        }
      }
    }

    roomSummaries.push({
      roomId: room.id,
      roomCode: room.code,
      totalSeats: orderedSeats.length,
      blockedSeats,
      usableSeats: roomUsable,
      accessibleSeats: roomAccessible,
    });
  }

  const accessibleRequiredCount = eligibleCandidates.filter(
    (c) => c.requiresAccessibleSeat === true
  ).length;

  return {
    session: input.session,
    policy: input.policy,
    candidates,
    eligibleCandidates,
    excludedCandidates,
    rooms,
    seats: allSeats,
    usableSeats,
    candidateById,
    roomById,
    seatById,
    seatsByRoomId,
    roomSummaries,
    totalUsableSeats,
    totalAccessibleUsableSeats,
    accessibleRequiredCount,
  };
}

/**
 * Validates uniqueness of candidate IDs/numbers, room IDs, seat IDs, seat coordinates,
 * room bounds, seat-to-room ownership, gap policy, and overall/accessible seat capacity.
 */
export function validateExamSeatingModel(
  input: ExamSeatingInputPayload
): ExamModelValidationResult {
  const issues: ExamModelIssue[] = [];

  if (input.policy.minimumSeatGap < 0) {
    issues.push({
      code: "INVALID_SEAT_GAP",
      message: `minimumSeatGap must be >= 0 (found ${input.policy.minimumSeatGap}).`,
      entityRefs: [],
    });
  }

  if (input.candidates.length === 0) {
    issues.push({
      code: "EMPTY_CANDIDATES",
      message: "At least one exam candidate is required.",
      entityRefs: [],
    });
  }

  if (input.rooms.length === 0) {
    issues.push({
      code: "EMPTY_ROOMS",
      message: "At least one exam room is required.",
      entityRefs: [],
    });
  }

  const seenCandidateIds = new Set<Uuid>();
  const seenCandidateNumbers = new Set<string>();
  for (const candidate of input.candidates) {
    if (seenCandidateIds.has(candidate.id)) {
      issues.push({
        code: "DUPLICATE_CANDIDATE_ID",
        message: `Duplicate candidate ID "${candidate.id}" (${candidate.candidateNumber}).`,
        entityRefs: [candidate.id],
      });
    }
    seenCandidateIds.add(candidate.id);

    const numKey = candidate.candidateNumber.trim().toLowerCase();
    if (seenCandidateNumbers.has(numKey)) {
      issues.push({
        code: "DUPLICATE_CANDIDATE_NUMBER",
        message: `Duplicate candidate number "${candidate.candidateNumber}".`,
        entityRefs: [candidate.id],
      });
    }
    seenCandidateNumbers.add(numKey);
  }

  const seenRoomIds = new Set<Uuid>();
  const seenSeatIds = new Set<Uuid>();
  const seenCoords = new Set<string>();

  for (const room of input.rooms) {
    if (seenRoomIds.has(room.id)) {
      issues.push({
        code: "DUPLICATE_ROOM_ID",
        message: `Duplicate exam room ID "${room.id}" (${room.code}).`,
        entityRefs: [room.id],
      });
    }
    seenRoomIds.add(room.id);

    for (const seat of room.seats) {
      if (seat.roomId !== room.id) {
        issues.push({
          code: "SEAT_ROOM_MISMATCH",
          message: `Seat ${seat.label} references roomId "${seat.roomId}" instead of "${room.id}".`,
          entityRefs: [seat.id, room.id],
        });
      }

      if (seat.row < 1 || seat.row > room.rows || seat.column < 1 || seat.column > room.columns) {
        issues.push({
          code: "SEAT_OUT_OF_BOUNDS",
          message: `Seat ${seat.label} at (${seat.row}, ${seat.column}) is outside room ${room.code} dimensions (${room.rows}x${room.columns}).`,
          entityRefs: [seat.id, room.id],
        });
      }

      if (seenSeatIds.has(seat.id)) {
        issues.push({
          code: "DUPLICATE_SEAT_ID",
          message: `Duplicate seat ID "${seat.id}" (${seat.label}).`,
          entityRefs: [seat.id],
        });
      }
      seenSeatIds.add(seat.id);

      const coordKey = makeSeatCoordinateKey(room.id, seat.row, seat.column);
      if (seenCoords.has(coordKey)) {
        issues.push({
          code: "DUPLICATE_SEAT_COORDINATE",
          message: `Duplicate seat coordinate (${seat.row}, ${seat.column}) in room ${room.code}.`,
          entityRefs: [seat.id, room.id],
        });
      }
      seenCoords.add(coordKey);
    }
  }

  const model = buildExamSeatingModel(input);
  if (model.eligibleCandidates.length > model.totalUsableSeats) {
    issues.push({
      code: "INSUFFICIENT_USABLE_SEATS",
      message: `${model.eligibleCandidates.length} eligible candidate(s) exceed ${model.totalUsableSeats} usable seat(s).`,
      entityRefs: [],
    });
  }

  if (model.accessibleRequiredCount > model.totalAccessibleUsableSeats) {
    issues.push({
      code: "INSUFFICIENT_ACCESSIBLE_SEATS",
      message: `${model.accessibleRequiredCount} candidate(s) require accessible seating, but only ${model.totalAccessibleUsableSeats} accessible usable seat(s) exist.`,
      entityRefs: [],
    });
  }

  issues.sort((a, b) => a.code.localeCompare(b.code) || a.message.localeCompare(b.message));

  return {
    isValid: issues.length === 0,
    issues,
  };
}

/* -------------------------------------------------------------------------- */
/* Synthetic Demo Fixture Builder                                             */
/* -------------------------------------------------------------------------- */

function buildGridRoom(
  code: string,
  name: string,
  rows: number,
  columns: number,
  blockedCoords: ReadonlySet<string> = new Set(),
  accessibleCoords: ReadonlySet<string> = new Set()
): ExamRoom {
  const roomId = deterministicUuid("demo-exam-room", code);
  const seats: ExamSeat[] = [];

  for (let r = 1; r <= rows; r += 1) {
    for (let c = 1; c <= columns; c += 1) {
      const coord = `${r}:${c}`;
      seats.push({
        id: deterministicUuid("demo-exam-seat", `${code}:${coord}`),
        roomId,
        label: `R${r}C${c}`,
        row: r,
        column: c,
        isBlocked: blockedCoords.has(coord),
        isAccessible: accessibleCoords.has(coord),
      });
    }
  }

  return {
    id: roomId,
    code,
    name,
    rows,
    columns,
    seats,
  };
}

export function createSampleExamSeatingInput(): ExamSeatingInputPayload {
  return {
    workflowKind: "exam-seating",
    session: {
      id: deterministicUuid("demo-exam-session", "MID-2026-01"),
      code: "MID-2026-01",
      title: "Mid-Semester Examination — Morning Session",
      examDate: "2026-12-22",
      startTime: "09:30",
      endTime: "12:30",
    },
    policy: {
      enforceCohortAlternation: true,
      enforceCourseSeparation: true,
      minimumSeatGap: 0,
    },
    candidates: [
      {
        id: deterministicUuid("demo-candidate", "EX-001"),
        candidateNumber: "EX-001",
        displayName: "Aarav Sen",
        cohort: "2026-A",
        courseCode: "CS101",
        requiresAccessibleSeat: true,
      },
      {
        id: deterministicUuid("demo-candidate", "EX-002"),
        candidateNumber: "EX-002",
        displayName: "Diya Bose",
        cohort: "2026-B",
        courseCode: "MA102",
      },
      {
        id: deterministicUuid("demo-candidate", "EX-003"),
        candidateNumber: "EX-003",
        displayName: "Kabir Das",
        cohort: "2026-A",
        courseCode: "CS101",
      },
      {
        id: deterministicUuid("demo-candidate", "EX-004"),
        candidateNumber: "EX-004",
        displayName: "Meera Nair",
        cohort: "2026-B",
        courseCode: "MA102",
      },
      {
        id: deterministicUuid("demo-candidate", "EX-005"),
        candidateNumber: "EX-005",
        displayName: "Rohan Roy",
        cohort: "2026-C",
        courseCode: "PH103",
      },
      {
        id: deterministicUuid("demo-candidate", "EX-006"),
        candidateNumber: "EX-006",
        displayName: "Ananya Pal",
        cohort: "2026-C",
        courseCode: "PH103",
      },
    ],
    rooms: [
      buildGridRoom("HALL-A", "Examination Hall A", 2, 3, new Set(["2:3"]), new Set(["1:1"])),
      buildGridRoom("HALL-B", "Examination Hall B", 2, 2, new Set(), new Set(["1:1"])),
    ],
  };
}
