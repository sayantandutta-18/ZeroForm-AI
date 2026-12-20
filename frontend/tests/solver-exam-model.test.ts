import assert from "node:assert/strict";
import test from "node:test";
import { examSeatingInputSchema } from "../src/schemas/index.ts";
import {
  areSeatsOrthogonallyAdjacent,
  buildExamSeatingModel,
  createSampleExamSeatingInput,
  doesSeatPairViolateGap,
  isSeatUsable,
  validateExamSeatingModel,
} from "../src/server/solver/index.ts";

test("CP-56 sample exam seating fixture passes Zod schema and model validation", () => {
  const input = createSampleExamSeatingInput();
  const parsed = examSeatingInputSchema.safeParse(input);
  assert.equal(parsed.success, true, parsed.success ? "" : JSON.stringify(parsed.error.issues));

  const validation = validateExamSeatingModel(input);
  assert.equal(validation.isValid, true, JSON.stringify(validation.issues));

  const model = buildExamSeatingModel(input);
  assert.equal(model.eligibleCandidates.length, 6);
  assert.equal(model.totalUsableSeats, 9); // HALL-A: 5 usable (1 blocked) + HALL-B: 4 usable
  assert.equal(model.totalAccessibleUsableSeats, 2);
  assert.equal(model.accessibleRequiredCount, 1);
  assert.equal(isSeatUsable(model.rooms[0]!.seats.find((s) => s.label === "R2C3")!), false);
});

test("CP-56 detects duplicate candidates, duplicate seats/coordinates, bounds, and capacity limits", () => {
  const base = createSampleExamSeatingInput();
  const firstCandidate = base.candidates[0]!;
  const firstRoom = base.rooms[0]!;
  const firstSeat = firstRoom.seats[0]!;

  const mutated = {
    ...base,
    policy: { ...base.policy, minimumSeatGap: -1 },
    candidates: [
      ...base.candidates,
      { ...firstCandidate }, // duplicate ID & number
    ],
    rooms: [
      {
        ...firstRoom,
        seats: [
          ...firstRoom.seats,
          { ...firstSeat }, // duplicate seat ID & coordinate
          {
            ...firstSeat,
            id: "99999999-9999-4999-8999-999999999999",
            roomId: "88888888-8888-4888-8888-888888888888", // mismatch
            row: 99, // out of bounds
            column: 99,
            label: "BAD",
          },
        ],
      },
    ],
  };

  const result = validateExamSeatingModel(mutated);
  assert.equal(result.isValid, false);
  const codes = new Set(result.issues.map((i) => i.code));
  assert.equal(codes.has("INVALID_SEAT_GAP"), true);
  assert.equal(codes.has("DUPLICATE_CANDIDATE_ID"), true);
  assert.equal(codes.has("DUPLICATE_CANDIDATE_NUMBER"), true);
  assert.equal(codes.has("DUPLICATE_SEAT_ID"), true);
  assert.equal(codes.has("DUPLICATE_SEAT_COORDINATE"), true);
  assert.equal(codes.has("SEAT_ROOM_MISMATCH"), true);
  assert.equal(codes.has("SEAT_OUT_OF_BOUNDS"), true);

  // Insufficient accessible and total seats
  const tinyRoom = {
    ...base,
    candidates: base.candidates.map((c) => ({ ...c, requiresAccessibleSeat: true })),
    rooms: [
      {
        ...firstRoom,
        seats: firstRoom.seats
          .slice(0, 2)
          .map((s) => ({ ...s, isBlocked: false, isAccessible: false })),
      },
    ],
  };
  const capResult = validateExamSeatingModel(tinyRoom);
  const capCodes = new Set(capResult.issues.map((i) => i.code));
  assert.equal(capCodes.has("INSUFFICIENT_USABLE_SEATS"), true);
  assert.equal(capCodes.has("INSUFFICIENT_ACCESSIBLE_SEATS"), true);
});

test("CP-56 seat adjacency and minimum seat gap checks operate accurately on coordinates", () => {
  const input = createSampleExamSeatingInput();
  const model = buildExamSeatingModel(input);
  const hallA = model.rooms.find((r) => r.code === "HALL-A")!;
  const hallB = model.rooms.find((r) => r.code === "HALL-B")!;
  const r1c1 = hallA.seats.find((s) => s.label === "R1C1")!;
  const r1c2 = hallA.seats.find((s) => s.label === "R1C2")!;
  const r1c3 = hallA.seats.find((s) => s.label === "R1C3")!;
  const r2c1 = hallA.seats.find((s) => s.label === "R2C1")!;
  const r2c2 = hallA.seats.find((s) => s.label === "R2C2")!;
  const otherRoomSeat = hallB.seats.find((s) => s.label === "R1C1")!;

  assert.equal(areSeatsOrthogonallyAdjacent(r1c1, r1c2), true);
  assert.equal(areSeatsOrthogonallyAdjacent(r1c1, r2c1), true);
  assert.equal(areSeatsOrthogonallyAdjacent(r1c1, r2c2), false); // diagonal
  assert.equal(areSeatsOrthogonallyAdjacent(r1c1, otherRoomSeat), false); // different room

  assert.equal(doesSeatPairViolateGap(r1c1, r1c2, 0), false);
  assert.equal(doesSeatPairViolateGap(r1c1, r1c2, 1), true);
  assert.equal(doesSeatPairViolateGap(r1c1, r1c3, 1), false);
  assert.equal(doesSeatPairViolateGap(r1c1, r1c3, 2), true);
});
