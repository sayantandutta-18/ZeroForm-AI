/**
 * Bounded schedule generation orchestration service (CP-31; extended in CP-38).
 * Automatically creates a pre-generation snapshot (CP-30) and delegates solving to `SolverPort`.
 */

import { randomUUID } from "node:crypto";
import type {
  ConstraintRule,
  GeneratedSchedule,
  InputDataset,
  Uuid,
  WorkflowOutputPayload,
  Workspace,
} from "@/types";
import {
  WorkspaceVersioningManager,
  type WorkspaceRepository,
  type WorkspaceWithVersion,
} from "../repositories/index.ts";
import { generateScheduleRequestSchema, validateWithSchema } from "../schemas.ts";
import {
  ServiceError,
  assertServerOnlyServiceContext,
  type ServiceContext,
  type SolverPort,
} from "./service.types.ts";

function createEmptyWorkflowOutput(kind: Workspace["workflowKind"]): WorkflowOutputPayload {
  switch (kind) {
    case "course-planner":
      return { workflowKind: kind, totalCreditsPlanned: 0, placements: [], unplacedCourseIds: [] };
    case "student-arrangement":
      return { workflowKind: kind, teams: [], unassignedStudentIds: [] };
    case "exam-seating":
      return { workflowKind: kind, allocations: [], unseatedCandidateIds: [] };
    case "teacher-schedule":
      return { workflowKind: kind, assignments: [], unscheduledRequirementIds: [] };
  }
}

const defaultSolverPort: SolverPort = {
  async solve(input: {
    workspace: Workspace;
    versionNumber: number;
    dataset: InputDataset | null;
    constraints: readonly ConstraintRule[];
    preserveLockedAssignments: boolean;
    maxIterations: number;
    timeoutMs: number;
    actorId: Uuid;
  }): Promise<GeneratedSchedule> {
    if (!input.dataset) {
      throw new ServiceError(
        "VALIDATION_FAILED",
        422,
        "Cannot generate a schedule without a saved input dataset."
      );
    }

    return {
      id: randomUUID(),
      workspaceId: input.workspace.id,
      versionNumber: input.versionNumber,
      workflowKind: input.workspace.workflowKind,
      status: "completed",
      output: createEmptyWorkflowOutput(input.workspace.workflowKind),
      assignments: [],
      hardConstraintsPassed: true,
      softScore: 100,
      explanations: [
        "Baseline service scaffold generated draft envelope (Phase 06 solver pending).",
      ],
      metadata: {
        solverVersion: "0.1.0-service-port",
        algorithm: "deterministic-port-stub",
        durationMs: 1,
        iterations: 1,
        timedOut: false,
        constraintSetHash: "stub",
        aiAssisted: false,
        generatedBy: input.actorId,
        generatedAt: new Date().toISOString(),
      },
    };
  },
};

export class GenerationService {
  private readonly repository: WorkspaceRepository;
  private readonly versioning: WorkspaceVersioningManager;
  private readonly solverPort: SolverPort;

  constructor(repository: WorkspaceRepository, solverPort: SolverPort = defaultSolverPort) {
    this.repository = repository;
    this.versioning = new WorkspaceVersioningManager(repository);
    this.solverPort = solverPort;
  }

  async generateSchedule(
    ctx: ServiceContext,
    workspaceId: Uuid,
    rawInput: unknown
  ): Promise<WorkspaceWithVersion> {
    assertServerOnlyServiceContext();
    const parsed = validateWithSchema(generateScheduleRequestSchema, rawInput);
    if (!parsed.ok) {
      throw new ServiceError("VALIDATION_FAILED", 422, parsed.message, parsed.details);
    }

    const preSnapshot = await this.versioning.snapshotBeforeGeneration(
      ctx.principal,
      workspaceId,
      parsed.data.expectedVersion,
      ctx.requestId
    );

    const schedule = await this.solverPort.solve({
      workspace: preSnapshot.workspace,
      versionNumber: preSnapshot.workspace.currentVersion + 1,
      dataset: preSnapshot.currentVersionSnapshot?.inputDataset ?? null,
      constraints: preSnapshot.currentVersionSnapshot?.constraints ?? [],
      preserveLockedAssignments: parsed.data.preserveLockedAssignments,
      maxIterations: parsed.data.maxIterations,
      timeoutMs: parsed.data.timeoutMs,
      actorId: preSnapshot.workspace.ownerUserId,
    });

    return this.repository.update(
      ctx.principal,
      workspaceId,
      preSnapshot.workspace.currentVersion,
      {
        status: schedule.status === "completed" ? "GENERATED" : "SOLVER_FAILED",
        schedule,
        changeSummary: `Generated schedule (${schedule.status})`,
        requestId: ctx.requestId,
      }
    );
  }
}
