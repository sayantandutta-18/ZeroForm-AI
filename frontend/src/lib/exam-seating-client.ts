import type {
  ExamCandidate,
  ExamRoom,
  ExamSeat,
  ExamSeatAllocation,
  ExamSeatingInputPayload,
} from "../types/index.ts";
import type { ApiEnvelope } from "./cbcs-client.ts";

export interface ExamSeatCellView {
  seat: ExamSeat;
  allocation: ExamSeatAllocation | null;
  candidate: ExamCandidate | null;
  hasConflict: boolean;
}

export interface ExamRoomGridView {
  room: ExamRoom;
  usableSeats: number;
  blockedSeats: number;
  assignedCount: number;
  cells: readonly ExamSeatCellView[];
}

export interface ExamSeatingViewSummary {
  roomGrids: readonly ExamRoomGridView[];
  unseatedCandidates: readonly ExamCandidate[];
  totalSeats: number;
  usableSeats: number;
  blockedSeats: number;
  seatedCount: number;
  unseatedCount: number;
}

export function buildExamSeatingView(
  inputPayload: ExamSeatingInputPayload | null,
  allocations: readonly ExamSeatAllocation[],
  unseatedCandidateIds: readonly string[]
): ExamSeatingViewSummary {
  if (!inputPayload) {
    return {
      roomGrids: [],
      unseatedCandidates: [],
      totalSeats: 0,
      usableSeats: 0,
      blockedSeats: 0,
      seatedCount: 0,
      unseatedCount: 0,
    };
  }

  const candidateMap = new Map(inputPayload.candidates.map((c) => [c.id, c]));
  const allocationBySeatId = new Map<string, ExamSeatAllocation>();
  const seatUseCounts = new Map<string, number>();

  for (const allocation of allocations) {
    seatUseCounts.set(allocation.seatId, (seatUseCounts.get(allocation.seatId) ?? 0) + 1);
    if (!allocationBySeatId.has(allocation.seatId)) {
      allocationBySeatId.set(allocation.seatId, allocation);
    }
  }

  let totalSeats = 0;
  let usableSeats = 0;
  let blockedSeats = 0;

  const roomGrids: ExamRoomGridView[] = inputPayload.rooms.map((room) => {
    const roomBlocked = room.seats.filter((s) => s.isBlocked).length;
    const roomUsable = room.seats.length - roomBlocked;
    totalSeats += room.seats.length;
    usableSeats += roomUsable;
    blockedSeats += roomBlocked;

    let assignedCount = 0;
    const sortedSeats = [...room.seats].sort((a, b) =>
      a.row !== b.row ? a.row - b.row : a.column - b.column
    );

    const cells: ExamSeatCellView[] = sortedSeats.map((seat) => {
      const allocation = allocationBySeatId.get(seat.id) ?? null;
      const candidate = allocation ? (candidateMap.get(allocation.candidateId) ?? null) : null;
      if (allocation) {
        assignedCount += 1;
      }
      const duplicateSeat = (seatUseCounts.get(seat.id) ?? 0) > 1;
      const assignedToBlocked = Boolean(allocation && seat.isBlocked);
      return {
        seat,
        allocation,
        candidate,
        hasConflict: duplicateSeat || assignedToBlocked,
      };
    });

    return {
      room,
      usableSeats: roomUsable,
      blockedSeats: roomBlocked,
      assignedCount,
      cells,
    };
  });

  const unseatedSet = new Set(unseatedCandidateIds);
  const seatedCandidateSet = new Set(allocations.map((a) => a.candidateId));
  const unseatedCandidates =
    allocations.length > 0 || unseatedCandidateIds.length > 0
      ? inputPayload.candidates.filter(
          (candidate) => unseatedSet.has(candidate.id) || !seatedCandidateSet.has(candidate.id)
        )
      : [];

  return {
    roomGrids,
    unseatedCandidates,
    totalSeats,
    usableSeats,
    blockedSeats,
    seatedCount: allocations.length,
    unseatedCount: unseatedCandidates.length,
  };
}

export function toggleExamSeatBlocked(
  inputPayload: ExamSeatingInputPayload,
  roomId: string,
  seatId: string
): ExamSeatingInputPayload {
  return {
    ...inputPayload,
    rooms: inputPayload.rooms.map((room) =>
      room.id !== roomId
        ? room
        : {
            ...room,
            seats: room.seats.map((seat) =>
              seat.id !== seatId ? seat : { ...seat, isBlocked: !seat.isBlocked }
            ),
          }
    ),
  };
}

export async function saveExamSeatingInputApi(
  workspaceId: string,
  expectedVersion: number,
  inputPayload: ExamSeatingInputPayload,
  changeSummary: string
): Promise<{ ok: true; currentVersion: number } | { ok: false; message: string }> {
  try {
    const response = await fetch(`/api/v1/workspaces/${workspaceId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedVersion,
        reason: "manual_save",
        inputPayload,
        changeSummary,
      }),
    });
    const body = (await response.json()) as ApiEnvelope<{
      workspace: { currentVersion: number };
    }>;
    if (!response.ok || !body.data || body.error) {
      return {
        ok: false,
        message: body.error?.message ?? `Failed to save seat map (${response.status}).`,
      };
    }
    return { ok: true, currentVersion: body.data.workspace.currentVersion };
  } catch {
    return {
      ok: false,
      message: "Network error while saving exam seating map.",
    };
  }
}
