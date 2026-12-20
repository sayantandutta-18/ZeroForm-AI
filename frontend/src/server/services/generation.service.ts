/**
 * Bounded schedule generation orchestration service (CP-31; extended in CP-38).
 * Automatically creates a pre-generation snapshot (CP-30), enforces runtime/iteration bounds,
 * delegates deterministic solving to `SolverPort`, and validates results via CP-37.
 */

import type {
  ConstraintRule,
  GeneratedSchedule,
  InputDataset,
  PlanLifecycleState,
  SolverRunStatus,
  Uuid,
  ValidationFinding,
  ValidationReport,
  Workspace,
} from "@/types";
import {
  WorkspaceVersioningManager,
  type WorkspaceRepository,
  type WorkspaceWithVersion,
} from "../repositories/index.ts";
import { generateScheduleRequestSchema, validateWithSchema } from "../schemas.ts";
import {
  buildTimedOutFallbackSchedule,
  runBoundedGeneration,
  type BoundedGenerationInput,
} from "./generation-runner.ts";
import {
  ServiceError,
  assertServerOnlyServiceContext,
  type ServiceContext,
  type SolverPort,
} from "./service.types.ts";
import { runDeterministicWorkspaceValidation } from "./validation-evaluators.ts";

export interface GenerationProgressSummary {
  phase: SolverRunStatus;
  percent: number;
  iterations: number;
  maxIterations: number;
  durationMs: number;
  timeoutMs: number;
  timedOut: boolean;
}

export interface WorkspaceGenerationResult extends WorkspaceWithVersion {
  workspaceId: Uuid;
  workspaceVersion: number;
  status: PlanLifecycleState;
  generationStatus: SolverRunStatus;
  progress: GenerationProgressSummary;
  schedule: GeneratedSchedule;
  validationReport: ValidationReport;
  warnings: readonly ValidationFinding[];
}

const defaultSolverPort: SolverPort = {
  async solve(input: {
    workspace: Workspace;
    versionNumber: number;
    dataset: InputDataset | null;
    constraints: readonly ConstraintRule[];
    previousSchedule?: GeneratedSchedule | null;
    preserveLockedAssignments: boolean;
    maxIterations: number;
    timeoutMs: number;
    actorId: Uuid;
  }): Promise<GeneratedSchedule> {
    return runBoundedGeneration(input).schedule;
  },
};

async function runSolverWithTimeout(
  solverPort: SolverPort,
  solverInput: BoundedGenerationInput
): Promise<GeneratedSchedule> {
  const startedAtMs = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    const schedule = await Promise.race([
      solverPort.solve(solverInput),
      new Promise<GeneratedSchedule>((resolve) => {
        timer = setTimeout(() => {
          resolve(buildTimedOutFallbackSchedule(solverInput, Date.now() - startedAtMs));
        }, solverInput.timeoutMs);
      }),
    ]);
    return schedule;
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export class GenerationService {
  private readonly repository: WorkspaceRepository;
  private readonly versioning: WorkspaceVersioningManager;
  private readonly solverPort: SolverPort;

  constructor(repository: WorkspaceRepository, solverPort: SolverPort = defaultSolverPort) {
    this.repository = repository;
    this.versioning = new WorkspaceVersioningManager(repository);
    this.solverPort = solverPort;
  }

  async generateScheduleResult(
    ctx: ServiceContext,
    workspaceId: Uuid,
    rawInput: unknown
  ): Promise<WorkspaceGenerationResult> {
    assertServerOnlyServiceContext();
    const parsed = validateWithSchema(generateScheduleRequestSchema, rawInput);
    if (!parsed.ok) {
      throw new ServiceError("VALIDATION_FAILED", 422, parsed.message, parsed.details);
    }

    const existing = await this.repository.getById(ctx.principal, workspaceId, "write");
    if (
      existing.workspace.currentVersion === parsed.data.expectedVersion &&
      !existing.currentVersionSnapshot?.inputDataset
    ) {
      throw new ServiceError(
        "VALIDATION_FAILED",
        422,
        "Cannot generate a schedule without a saved input dataset."
      );
    }

    const preSnapshot = await this.versioning.snapshotBeforeGeneration(
      ctx.principal,
      workspaceId,
      parsed.data.expectedVersion,
      ctx.requestId
    );

    const dataset = preSnapshot.currentVersionSnapshot?.inputDataset ?? null;
    const constraints = preSnapshot.currentVersionSnapshot?.constraints ?? [];
    const targetVersion = preSnapshot.workspace.currentVersion + 1;

    const solverInput: BoundedGenerationInput = {
      workspace: preSnapshot.workspace,
      versionNumber: targetVersion,
      dataset,
      constraints,
      previousSchedule: preSnapshot.currentVersionSnapshot?.schedule ?? null,
      preserveLockedAssignments: parsed.data.preserveLockedAssignments,
      maxIterations: parsed.data.maxIterations,
      timeoutMs: parsed.data.timeoutMs,
      actorId: preSnapshot.workspace.ownerUserId,
    };

    const schedule = await runSolverWithTimeout(this.solverPort, solverInput);
    const validationReport = runDeterministicWorkspaceValidation({
      workspaceId: preSnapshot.workspace.id,
      versionNumber: targetVersion,
      workflowKind: preSnapshot.workspace.workflowKind,
      datasetPayload: dataset ? dataset.payload : null,
      scheduleOutput: schedule.output,
      constraints,
      validatedAt: schedule.metadata.generatedAt,
    });

    const updated = await this.repository.update(
      ctx.principal,
      workspaceId,
      preSnapshot.workspace.currentVersion,
      {
        status: schedule.status === "completed" ? "GENERATED" : "SOLVER_FAILED",
        schedule,
        validationReport,
        changeSummary: `Generated schedule (${schedule.status})`,
        requestId: ctx.requestId,
      }
    );

    const iterations = schedule.metadata.iterations;
    const percent =
      schedule.status === "timed_out"
        ? Math.min(99, Math.max(1, Math.round((iterations / parsed.data.maxIterations) * 100)))
        : 100;

    return {
      ...updated,
      workspaceId: updated.workspace.id,
      workspaceVersion: updated.workspace.currentVersion,
      status: updated.workspace.status,
      generationStatus: schedule.status,
      progress: {
        phase: schedule.status,
        percent,
        iterations,
        maxIterations: parsed.data.maxIterations,
        durationMs: schedule.metadata.durationMs,
        timeoutMs: parsed.data.timeoutMs,
        timedOut: schedule.metadata.timedOut,
      },
      schedule,
      validationReport,
      warnings: validationReport.findings,
    };
  }

  async generateSchedule(
    ctx: ServiceContext,
    workspaceId: Uuid,
    rawInput: unknown
  ): Promise<WorkspaceWithVersion> {
    return this.generateScheduleResult(ctx, workspaceId, rawInput);
  }
}
