/**
 * Deterministic validation service boundary (CP-31; extended with full solver rules in CP-37).
 */

import type {
  ConstraintRule,
  GeneratedSchedule,
  InputDataset,
  PlanLifecycleState,
  Uuid,
  ValidationReport,
  Workspace,
} from "@/types";
import type { WorkspaceRepository } from "../repositories/index.ts";
import { validateWithSchema, validateWorkspaceRequestSchema } from "../schemas.ts";
import {
  ServiceError,
  assertServerOnlyServiceContext,
  type ServiceContext,
  type ValidatorPort,
} from "./service.types.ts";
import { runDeterministicWorkspaceValidation } from "./validation-evaluators.ts";

export interface WorkspaceValidationResult {
  workspaceId: Uuid;
  workspaceVersion: number;
  status: PlanLifecycleState;
  report: ValidationReport;
}

const defaultValidatorPort: ValidatorPort = {
  async validate(input: {
    workspace: Workspace;
    versionNumber: number;
    dataset: InputDataset | null;
    constraints: readonly ConstraintRule[];
    schedule: GeneratedSchedule | null;
  }): Promise<ValidationReport> {
    return runDeterministicWorkspaceValidation({
      workspaceId: input.workspace.id,
      versionNumber: input.versionNumber,
      workflowKind: input.workspace.workflowKind,
      datasetPayload: input.dataset ? input.dataset.payload : null,
      scheduleOutput: input.schedule ? input.schedule.output : null,
      constraints: input.constraints,
      validatedAt: new Date().toISOString(),
    });
  },
};

export class ValidationService {
  private readonly repository: WorkspaceRepository;
  private readonly validatorPort: ValidatorPort;

  constructor(
    repository: WorkspaceRepository,
    validatorPort: ValidatorPort = defaultValidatorPort
  ) {
    this.repository = repository;
    this.validatorPort = validatorPort;
  }

  async validateWorkspaceResult(
    ctx: ServiceContext,
    workspaceId: Uuid,
    rawInput: unknown
  ): Promise<WorkspaceValidationResult> {
    assertServerOnlyServiceContext();
    const parsed = validateWithSchema(validateWorkspaceRequestSchema, rawInput);
    if (!parsed.ok) {
      throw new ServiceError("VALIDATION_FAILED", 422, parsed.message, parsed.details);
    }

    const { workspace, currentVersionSnapshot } = await this.repository.getById(
      ctx.principal,
      workspaceId,
      "write"
    );
    const report = await this.validatorPort.validate({
      workspace,
      versionNumber: workspace.currentVersion,
      dataset: currentVersionSnapshot?.inputDataset ?? null,
      constraints: currentVersionSnapshot?.constraints ?? [],
      schedule: currentVersionSnapshot?.schedule ?? null,
    });

    const updated = await this.repository.update(
      ctx.principal,
      workspaceId,
      parsed.data.expectedVersion,
      {
        status: report.isValid ? "VALIDATED" : "VALIDATION_FAILED",
        validationReport: report,
        changeSummary: report.isValid ? "Validation passed" : "Validation failed",
        requestId: ctx.requestId,
      }
    );

    return {
      workspaceId: updated.workspace.id,
      workspaceVersion: updated.workspace.currentVersion,
      status: updated.workspace.status,
      report,
    };
  }

  async validateWorkspace(
    ctx: ServiceContext,
    workspaceId: Uuid,
    rawInput: unknown
  ): Promise<ValidationReport> {
    const result = await this.validateWorkspaceResult(ctx, workspaceId, rawInput);
    return result.report;
  }
}
