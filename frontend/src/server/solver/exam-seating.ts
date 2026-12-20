/**
 * Deterministic Exam Seating Arrangement validator and bounded heuristic generator (CP-57).
 *
 * Enforces unique seat/candidate assignment, blocked seat exclusion, accessible seating,
 * cohort alternation, course separation, minimum seat gaps, room capacity limits, and
 * balanced room utilization. Preserves locked allocations and reports unseated candidates
 * explicitly without claiming global optimality.
 *
 * Pure module: reuses CP-51 (`evaluateRules`) and CP-56 (`exam-model`).
 */

import type {
  AllocationAssignment,
  ConstraintRule,
  ExamCandidate,
  ExamSeat,
  ExamSeatAllocation,
  ExamSeatingInputPayload,
  ExamSeatingOutputPayload,
  GeneratedSchedule,
  IsoTimestamp,
  SolverRunStatus,
  Uuid,
} from "@/types";
import {
  SOLVER_VERSION,
  computeConstraintSetHash,
  deterministicUuid,
  evaluateRules,
  formatRuleExplanation,
  type RuleEngineOutcome,
  type RuleEvaluator,
  type RuleFindingDraft,
} from "./constraints.ts";
import {
  areSeatsOrthogonallyAdjacent,
  buildExamSeatingModel,
  doesSeatPairViolateGap,
  validateExamSeatingModel,
  type ExamSeatingModel,
} from "./exam-model.ts";

export const EXAM_GENERATOR_ALGORITHM = "exam-seating-mrv-separation-v1" as const;

export interface ValidateExamSeatingInput {
  readonly workspaceId: Uuid;
  readonly versionNumber: number;
  readonly input: ExamSeatingInputPayload;
  readonly output: ExamSeatingOutputPayload;
  readonly constraints?: readonly ConstraintRule[];
  readonly validatedAt: IsoTimestamp;
}

export interface GenerateExamSeatingOptions {
  readonly workspaceId: Uuid;
  readonly versionNumber: number;
  readonly input: ExamSeatingInputPayload;
  readonly constraints?: readonly ConstraintRule[];
  readonly lockedAllocations?: readonly ExamSeatAllocation[];
  readonly maxIterations?: number;
  readonly generatedBy: Uuid;
  readonly generatedAt: IsoTimestamp;
}

export interface GenerateExamSeatingResult {
  readonly schedule: GeneratedSchedule<"exam-seating">;
  readonly validation: RuleEngineOutcome;
}

interface ExamValidationData {
  readonly model: ExamSeatingModel;
  readonly input: ExamSeatingInputPayload;
  readonly output: ExamSeatingOutputPayload;
}

/* -------------------------------------------------------------------------- */
/* Validator                                                                  */
/* -------------------------------------------------------------------------- */

function buildExamEvaluators(): Readonly<Record<string, RuleEvaluator<ExamValidationData>>> {
  return {
    SYS_INPUT_COMPLETENESS: (data, _rule, def) => {
      const result = validateExamSeatingModel(data.input);
      return result.issues.map((issue): RuleFindingDraft => ({
        ruleCode: def.code,
        entityRefs: issue.entityRefs,
        message: `Input completeness issue (${issue.code}).`,
        explanation: formatRuleExplanation(def.explanationTemplate, {
          missingField: issue.message,
        }),
      }));
    },

    EXAM_SEAT_UNIQUE: (data, _rule, def) => {
      const bySeat = new Map<Uuid, ExamSeatAllocation[]>();
      for (const alloc of data.output.allocations) {
        const list = bySeat.get(alloc.seatId) ?? [];
        list.push(alloc);
        bySeat.set(alloc.seatId, list);
      }

      const findings: RuleFindingDraft[] = [];
      for (const [seatId, allocs] of bySeat.entries()) {
        if (allocs.length > 1) {
          const seat = data.model.seatById.get(seatId);
          findings.push({
            ruleCode: def.code,
            entityRefs: [seatId, ...allocs.map((a) => a.candidateId)],
            message: `Seat ${seat?.label ?? seatId} assigned to ${allocs.length} candidates.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              seatLabel: seat?.label ?? seatId,
            }),
          });
        }
      }
      return findings;
    },

    EXAM_CANDIDATE_UNIQUE: (data, _rule, def) => {
      const byCandidate = new Map<Uuid, ExamSeatAllocation[]>();
      for (const alloc of data.output.allocations) {
        const list = byCandidate.get(alloc.candidateId) ?? [];
        list.push(alloc);
        byCandidate.set(alloc.candidateId, list);
      }

      const findings: RuleFindingDraft[] = [];
      for (const [candidateId, allocs] of byCandidate.entries()) {
        if (allocs.length > 1) {
          const candidate = data.model.candidateById.get(candidateId);
          findings.push({
            ruleCode: def.code,
            entityRefs: [candidateId, ...allocs.map((a) => a.seatId)],
            message: `Candidate ${candidate?.candidateNumber ?? candidateId} assigned to ${allocs.length} seats.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              candidateNumber: candidate?.candidateNumber ?? candidateId,
            }),
          });
        }
      }
      return findings;
    },

    EXAM_SEAT_BLOCKED: (data, _rule, def) => {
      const findings: RuleFindingDraft[] = [];
      for (const alloc of data.output.allocations) {
        const seat = data.model.seatById.get(alloc.seatId);
        if (seat?.isBlocked) {
          findings.push({
            ruleCode: def.code,
            entityRefs: [alloc.candidateId, seat.id, seat.roomId],
            message: `Candidate ${alloc.candidateNumber} assigned to blocked seat ${seat.label}.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              candidateNumber: alloc.candidateNumber,
              seatLabel: seat.label,
            }),
          });
        }
      }
      return findings;
    },

    EXAM_ACCESSIBLE_SEAT: (data, _rule, def) => {
      const findings: RuleFindingDraft[] = [];
      for (const alloc of data.output.allocations) {
        const candidate = data.model.candidateById.get(alloc.candidateId);
        const seat = data.model.seatById.get(alloc.seatId);
        if (candidate?.requiresAccessibleSeat && seat && !seat.isAccessible) {
          findings.push({
            ruleCode: def.code,
            entityRefs: [candidate.id, seat.id, seat.roomId],
            message: `Candidate ${candidate.candidateNumber} requires an accessible seat (${seat.label} is not accessible).`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              candidateNumber: candidate.candidateNumber,
              seatLabel: seat.label,
            }),
          });
        }
      }
      return findings;
    },

    EXAM_COHORT_ALTERNATION: (data, _rule, def) => {
      if (!data.model.policy.enforceCohortAlternation) {
        return [];
      }
      const findings: RuleFindingDraft[] = [];
      const allocs = [...data.output.allocations].sort((a, b) => a.seatId.localeCompare(b.seatId));

      for (let i = 0; i < allocs.length; i += 1) {
        const a = allocs[i];
        if (!a) {
          continue;
        }
        const seatA = data.model.seatById.get(a.seatId);
        const candA = data.model.candidateById.get(a.candidateId);
        if (!seatA || !candA) {
          continue;
        }
        for (let j = i + 1; j < allocs.length; j += 1) {
          const b = allocs[j];
          if (!b) {
            continue;
          }
          const seatB = data.model.seatById.get(b.seatId);
          const candB = data.model.candidateById.get(b.candidateId);
          if (!seatB || !candB) {
            continue;
          }
          if (areSeatsOrthogonallyAdjacent(seatA, seatB) && candA.cohort === candB.cohort) {
            findings.push({
              ruleCode: def.code,
              entityRefs: [candA.id, candB.id, seatA.id, seatB.id],
              message: `Adjacent seats ${seatA.label} and ${seatB.label} share cohort ${candA.cohort}.`,
              explanation: formatRuleExplanation(def.explanationTemplate, {
                seatA: seatA.label,
                seatB: seatB.label,
                cohort: candA.cohort,
              }),
            });
          }
        }
      }
      return findings;
    },

    EXAM_COURSE_SEPARATION: (data, _rule, def) => {
      if (!data.model.policy.enforceCourseSeparation) {
        return [];
      }
      const findings: RuleFindingDraft[] = [];
      const allocs = [...data.output.allocations].sort((a, b) => a.seatId.localeCompare(b.seatId));

      for (let i = 0; i < allocs.length; i += 1) {
        const a = allocs[i];
        if (!a) {
          continue;
        }
        const seatA = data.model.seatById.get(a.seatId);
        const candA = data.model.candidateById.get(a.candidateId);
        if (!seatA || !candA) {
          continue;
        }
        for (let j = i + 1; j < allocs.length; j += 1) {
          const b = allocs[j];
          if (!b) {
            continue;
          }
          const seatB = data.model.seatById.get(b.seatId);
          const candB = data.model.candidateById.get(b.candidateId);
          if (!seatB || !candB) {
            continue;
          }
          if (areSeatsOrthogonallyAdjacent(seatA, seatB) && candA.courseCode === candB.courseCode) {
            findings.push({
              ruleCode: def.code,
              entityRefs: [candA.id, candB.id, seatA.id, seatB.id],
              message: `Adjacent seats ${seatA.label} and ${seatB.label} share course ${candA.courseCode}.`,
              explanation: formatRuleExplanation(def.explanationTemplate, {
                seatA: seatA.label,
                seatB: seatB.label,
                courseCode: candA.courseCode,
              }),
            });
          }
        }
      }
      return findings;
    },

    EXAM_MIN_SEAT_GAP: (data, _rule, def) => {
      const gap = data.model.policy.minimumSeatGap;
      if (gap <= 0) {
        return [];
      }
      const findings: RuleFindingDraft[] = [];
      const allocs = [...data.output.allocations].sort((a, b) => a.seatId.localeCompare(b.seatId));

      for (let i = 0; i < allocs.length; i += 1) {
        const a = allocs[i];
        if (!a) {
          continue;
        }
        const seatA = data.model.seatById.get(a.seatId);
        if (!seatA) {
          continue;
        }
        for (let j = i + 1; j < allocs.length; j += 1) {
          const b = allocs[j];
          if (!b) {
            continue;
          }
          const seatB = data.model.seatById.get(b.seatId);
          if (!seatB) {
            continue;
          }
          if (doesSeatPairViolateGap(seatA, seatB, gap)) {
            findings.push({
              ruleCode: def.code,
              entityRefs: [a.candidateId, b.candidateId, seatA.id, seatB.id],
              message: `Seats ${seatA.label} and ${seatB.label} violate minimumSeatGap=${gap}.`,
              explanation: formatRuleExplanation(def.explanationTemplate, {
                seatA: seatA.label,
                seatB: seatB.label,
                minimumGap: gap,
              }),
            });
          }
        }
      }
      return findings;
    },

    EXAM_CANDIDATE_UNSEATED: (data, _rule, def) => {
      const seatedIds = new Set(data.output.allocations.map((a) => a.candidateId));
      const reported = new Set<Uuid>();
      const findings: RuleFindingDraft[] = [];

      for (const candidate of data.model.eligibleCandidates) {
        if (!seatedIds.has(candidate.id)) {
          reported.add(candidate.id);
          findings.push({
            ruleCode: def.code,
            entityRefs: [candidate.id],
            message: `Candidate ${candidate.candidateNumber} is unseated.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              candidateNumber: candidate.candidateNumber,
            }),
          });
        }
      }

      for (const unseatedId of data.output.unseatedCandidateIds) {
        if (reported.has(unseatedId)) {
          continue;
        }
        const candidate = data.model.candidateById.get(unseatedId);
        findings.push({
          ruleCode: def.code,
          entityRefs: [unseatedId],
          message: `Candidate ${candidate?.candidateNumber ?? unseatedId} is marked unseated.`,
          explanation: formatRuleExplanation(def.explanationTemplate, {
            candidateNumber: candidate?.candidateNumber ?? unseatedId,
          }),
        });
      }

      return findings;
    },

    EXAM_ROOM_CAPACITY_EXCEEDED: (data, _rule, def) => {
      const countByRoom = new Map<Uuid, number>();
      for (const alloc of data.output.allocations) {
        countByRoom.set(alloc.roomId, (countByRoom.get(alloc.roomId) ?? 0) + 1);
      }

      const findings: RuleFindingDraft[] = [];
      for (const summary of data.model.roomSummaries) {
        const allocated = countByRoom.get(summary.roomId) ?? 0;
        if (allocated > summary.usableSeats) {
          findings.push({
            ruleCode: def.code,
            entityRefs: [summary.roomId],
            message: `Room ${summary.roomCode} has ${allocated} candidates for ${summary.usableSeats} usable seats.`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              roomCode: summary.roomCode,
              allocated,
              usableSeats: summary.usableSeats,
            }),
          });
        }
      }
      return findings;
    },

    EXAM_ROOM_UTILIZATION_BALANCE: (data, _rule, def) => {
      const activeSummaries = data.model.roomSummaries.filter((s) => s.usableSeats > 0);
      if (activeSummaries.length < 2) {
        return [];
      }
      const countByRoom = new Map<Uuid, number>();
      for (const alloc of data.output.allocations) {
        countByRoom.set(alloc.roomId, (countByRoom.get(alloc.roomId) ?? 0) + 1);
      }
      const utilizations = activeSummaries.map((s) => ({
        summary: s,
        pct: Math.round(((countByRoom.get(s.roomId) ?? 0) / s.usableSeats) * 100),
      }));
      const avg = Math.round(
        utilizations.reduce((sum, item) => sum + item.pct, 0) / utilizations.length
      );

      const findings: RuleFindingDraft[] = [];
      for (const item of utilizations) {
        if (Math.abs(item.pct - avg) > 35) {
          findings.push({
            ruleCode: def.code,
            entityRefs: [item.summary.roomId],
            message: `Room ${item.summary.roomCode} utilization (${item.pct}%) diverges from average (${avg}%).`,
            explanation: formatRuleExplanation(def.explanationTemplate, {
              roomCode: item.summary.roomCode,
              utilization: item.pct,
              average: avg,
            }),
          });
        }
      }
      return findings;
    },
  };
}

export function validateExamSeating(params: ValidateExamSeatingInput): RuleEngineOutcome {
  const model = buildExamSeatingModel(params.input);

  return evaluateRules<ExamValidationData>(
    {
      workspaceId: params.workspaceId,
      versionNumber: params.versionNumber,
      workflowKind: "exam-seating",
      rules: params.constraints ?? [],
      data: {
        model,
        input: params.input,
        output: params.output,
      },
      validatedAt: params.validatedAt,
    },
    buildExamEvaluators()
  );
}

/* -------------------------------------------------------------------------- */
/* Generator                                                                  */
/* -------------------------------------------------------------------------- */

function orderCandidatesForSeating(candidates: readonly ExamCandidate[]): readonly ExamCandidate[] {
  const cohortCounts = new Map<string, number>();
  const courseCounts = new Map<string, number>();
  for (const c of candidates) {
    cohortCounts.set(c.cohort, (cohortCounts.get(c.cohort) ?? 0) + 1);
    courseCounts.set(c.courseCode, (courseCounts.get(c.courseCode) ?? 0) + 1);
  }

  return [...candidates].sort((a, b) => {
    // Accessible-seat candidates placed first to prevent scarce seat starvation.
    const accA = a.requiresAccessibleSeat ? 1 : 0;
    const accB = b.requiresAccessibleSeat ? 1 : 0;
    if (accA !== accB) {
      return accB - accA;
    }
    const cohortDiff = (cohortCounts.get(b.cohort) ?? 0) - (cohortCounts.get(a.cohort) ?? 0);
    if (cohortDiff !== 0) {
      return cohortDiff;
    }
    const courseDiff =
      (courseCounts.get(b.courseCode) ?? 0) - (courseCounts.get(a.courseCode) ?? 0);
    if (courseDiff !== 0) {
      return courseDiff;
    }
    return a.candidateNumber.localeCompare(b.candidateNumber) || a.id.localeCompare(b.id);
  });
}

function toExamAllocationAssignments(
  workspaceId: Uuid,
  versionNumber: number,
  allocations: readonly ExamSeatAllocation[],
  seatById: ReadonlyMap<Uuid, ExamSeat>
): readonly AllocationAssignment[] {
  return allocations.map((alloc) => {
    const seat = seatById.get(alloc.seatId);
    return {
      id: alloc.assignmentId,
      workspaceId,
      versionNumber,
      entityType: "candidate",
      entityId: alloc.candidateId,
      resourceId: alloc.roomId,
      slotId: null,
      position: seat ? { row: seat.row, column: seat.column } : undefined,
      isLocked: alloc.isLocked,
      metadata: {
        candidateNumber: alloc.candidateNumber,
        seatId: alloc.seatId,
        seatLabel: alloc.seatLabel,
      },
    };
  });
}

export function generateExamSeating(
  options: GenerateExamSeatingOptions
): GenerateExamSeatingResult {
  const maxIterations = Math.max(1, options.maxIterations ?? 10000);
  const constraints = options.constraints ?? [];
  const model = buildExamSeatingModel(options.input);

  const allocations: ExamSeatAllocation[] = [];
  const seatedCandidateIds = new Set<Uuid>();
  const occupiedSeatIds = new Set<Uuid>();
  const occupantBySeatId = new Map<Uuid, ExamCandidate>();
  const roomAllocatedCount = new Map<Uuid, number>();
  const unseatedCandidateIds: Uuid[] = [];

  // 1. Preserve locked allocations first.
  const sortedLocked = [...(options.lockedAllocations ?? [])].sort(
    (a, b) =>
      a.candidateNumber.localeCompare(b.candidateNumber) ||
      a.assignmentId.localeCompare(b.assignmentId)
  );
  for (const locked of sortedLocked) {
    allocations.push({ ...locked, isLocked: true });
    seatedCandidateIds.add(locked.candidateId);
    occupiedSeatIds.add(locked.seatId);
    const cand = model.candidateById.get(locked.candidateId);
    if (cand) {
      occupantBySeatId.set(locked.seatId, cand);
    }
    roomAllocatedCount.set(locked.roomId, (roomAllocatedCount.get(locked.roomId) ?? 0) + 1);
  }

  function isSeatValidForCandidate(candidate: ExamCandidate, seat: ExamSeat): boolean {
    if (seat.isBlocked || occupiedSeatIds.has(seat.id)) {
      return false;
    }
    if (candidate.requiresAccessibleSeat && !seat.isAccessible) {
      return false;
    }
    for (const [occSeatId, occCandidate] of occupantBySeatId.entries()) {
      const occSeat = model.seatById.get(occSeatId);
      if (!occSeat || occSeat.roomId !== seat.roomId) {
        continue;
      }
      if (doesSeatPairViolateGap(seat, occSeat, model.policy.minimumSeatGap)) {
        return false;
      }
      if (areSeatsOrthogonallyAdjacent(seat, occSeat)) {
        if (model.policy.enforceCohortAlternation && occCandidate.cohort === candidate.cohort) {
          return false;
        }
        if (
          model.policy.enforceCourseSeparation &&
          occCandidate.courseCode === candidate.courseCode
        ) {
          return false;
        }
      }
    }
    return true;
  }

  // 2. Bounded deterministic placement loop.
  const remaining = orderCandidatesForSeating(
    model.eligibleCandidates.filter((c) => !seatedCandidateIds.has(c.id))
  );

  const usableCountByRoom = new Map(
    model.roomSummaries.map((s) => [s.roomId, Math.max(1, s.usableSeats)])
  );

  let iterations = 0;
  let timedOut = false;

  for (const candidate of remaining) {
    if (timedOut) {
      unseatedCandidateIds.push(candidate.id);
      continue;
    }

    let bestSeat: { seat: ExamSeat; score: number } | undefined;

    for (const seat of model.usableSeats) {
      iterations += 1;
      if (iterations > maxIterations) {
        timedOut = true;
        break;
      }
      if (!isSeatValidForCandidate(candidate, seat)) {
        continue;
      }
      const roomUsed = roomAllocatedCount.get(seat.roomId) ?? 0;
      const roomCap = usableCountByRoom.get(seat.roomId) ?? 1;
      const utilizationRatio = roomUsed / roomCap;
      // Prefer balanced room utilization, preserve accessible seats for accessible candidates,
      // and order deterministically by row then column.
      const nonNeededAccessiblePenalty =
        !candidate.requiresAccessibleSeat && seat.isAccessible ? 500 : 0;
      const score =
        Math.round(utilizationRatio * 1000) +
        nonNeededAccessiblePenalty +
        seat.row * 10 +
        seat.column;

      if (!bestSeat || score < bestSeat.score) {
        bestSeat = { seat, score };
      }
    }

    if (bestSeat) {
      const allocation: ExamSeatAllocation = {
        assignmentId: deterministicUuid(
          "exam-allocation",
          `${options.workspaceId}:${options.versionNumber}:${candidate.id}`
        ),
        candidateId: candidate.id,
        candidateNumber: candidate.candidateNumber,
        roomId: bestSeat.seat.roomId,
        seatId: bestSeat.seat.id,
        seatLabel: bestSeat.seat.label,
        isLocked: false,
      };
      allocations.push(allocation);
      seatedCandidateIds.add(candidate.id);
      occupiedSeatIds.add(bestSeat.seat.id);
      occupantBySeatId.set(bestSeat.seat.id, candidate);
      roomAllocatedCount.set(
        bestSeat.seat.roomId,
        (roomAllocatedCount.get(bestSeat.seat.roomId) ?? 0) + 1
      );
    } else {
      unseatedCandidateIds.push(candidate.id);
    }
  }

  allocations.sort(
    (a, b) =>
      a.candidateNumber.localeCompare(b.candidateNumber) ||
      a.assignmentId.localeCompare(b.assignmentId)
  );
  unseatedCandidateIds.sort();

  const output: ExamSeatingOutputPayload = {
    workflowKind: "exam-seating",
    allocations,
    unseatedCandidateIds,
  };

  // 3. Independent validation pass.
  const validation = validateExamSeating({
    workspaceId: options.workspaceId,
    versionNumber: options.versionNumber,
    input: options.input,
    output,
    constraints,
    validatedAt: options.generatedAt,
  });

  let status: SolverRunStatus = "completed";
  if (timedOut) {
    status = "timed_out";
  } else if (!validation.isValid || unseatedCandidateIds.length > 0) {
    status = "infeasible";
  }

  const explanations: string[] = [
    `Generated with bounded deterministic heuristic (${EXAM_GENERATOR_ALGORITHM}); global optimality is not guaranteed.`,
    `Seated ${allocations.length} of ${model.eligibleCandidates.length} eligible candidate(s); excluded: ${model.excludedCandidates.length}.`,
  ];
  if (sortedLocked.length > 0) {
    explanations.push(`Preserved ${sortedLocked.length} locked seat allocation(s).`);
  }
  if (unseatedCandidateIds.length > 0) {
    explanations.push(
      `Could not seat ${unseatedCandidateIds.length} candidate(s) under current room capacity and separation rules.`
    );
  }
  if (timedOut) {
    explanations.push(`Iteration bound (${maxIterations}) reached before completing seat search.`);
  }

  const constraintSetHash = computeConstraintSetHash(constraints);
  const scheduleId = deterministicUuid(
    "exam-schedule",
    `${options.workspaceId}:${options.versionNumber}:${constraintSetHash}:${status}`
  );

  const schedule: GeneratedSchedule<"exam-seating"> = {
    id: scheduleId,
    workspaceId: options.workspaceId,
    versionNumber: options.versionNumber,
    workflowKind: "exam-seating",
    status,
    output,
    assignments: toExamAllocationAssignments(
      options.workspaceId,
      options.versionNumber,
      allocations,
      model.seatById
    ),
    hardConstraintsPassed: validation.isValid,
    softScore: validation.softScore,
    explanations,
    metadata: {
      solverVersion: SOLVER_VERSION,
      algorithm: EXAM_GENERATOR_ALGORITHM,
      seed: 0,
      durationMs: 0,
      iterations: Math.min(iterations, maxIterations),
      timedOut,
      constraintSetHash,
      aiAssisted: false,
      generatedBy: options.generatedBy,
      generatedAt: options.generatedAt,
    },
  };

  return { schedule, validation };
}
