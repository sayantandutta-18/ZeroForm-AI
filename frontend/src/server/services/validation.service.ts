/**
 * Deterministic validation service boundary (CP-31; extended with full solver rules in CP-37).
 */

import { randomUUID } from "node:crypto";
import type {
  ConstraintRule,
  GeneratedSchedule,
  InputDataset,
  Uuid,
  ValidationFinding,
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

const defaultValidatorPort: ValidatorPort = {
  async validate(input: {
    workspace: Workspace;
    versionNumber: number;
    dataset: InputDataset | null;
    constraints: readonly ConstraintRule[];
    schedule: GeneratedSchedule | null;
  }): Promise<ValidationReport> {
    const findings: ValidationFinding[] = [];
    if (!input.dataset) {
      findings.push({
        id: randomUUID(),
        ruleCode: "MISSING_INPUT_DATASET",
        severity: "error",
        entityRefs: [input.workspace.id],
        message: "Input dataset is required before validation.",
        explanation: "Load a demo dataset or import/enter workflow inputs first.",
      });
    }

    const pendingRules = input.constraints.filter(
      (rule) => rule.confirmationStatus === "pending_confirmation"
    );
    if (pendingRules.length > 0) {
      findings.push({
        id: randomUUID(),
        ruleCode: "UNCONFIRMED_CONSTRAINTS",
        severity: "warning",
        entityRefs: pendingRules.map((r) => r.id),
        message: `${pendingRules.length} constraint(s) await user confirmation.`,
        explanation: "Unconfirmed AI-proposed rules do not take effect until confirmed.",
      });
    }

    const hardViolationCount = findings.filter((f) => f.severity === "error").length;
    const softWarningCount = findings.filter((f) => f.severity === "warning").length;

    return {
      id: randomUUID(),
      workspaceId: input.workspace.id,
      versionNumber: input.versionNumber,
      validatorVersion: "0.1.0-structural",
      isValid: hardViolationCount === 0,
      hardViolationCount,
      softWarningCount,
      findings,
      validatedAt: new Date().toISOString(),
    };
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

  async validateWorkspace(
    ctx: ServiceContext,
    workspaceId: Uuid,
    rawInput: unknown
  ): Promise<ValidationReport> {
    assertServerOnlyServiceContext();
    const parsed = validateWithSchema(validateWorkspaceRequestSchema, rawInput);
    if (!parsed.ok) {
      throw new ServiceError("VALIDATION_FAILED", 422, parsed.message, parsed.details);
    }

    const { workspace, currentVersionSnapshot } = await this.repository.getById(
      ctx.principal,
      workspaceId
    );
    const report = await this.validatorPort.validate({
      workspace,
      versionNumber: workspace.currentVersion,
      dataset: currentVersionSnapshot?.inputDataset ?? null,
      constraints: currentVersionSnapshot?.constraints ?? [],
      schedule: currentVersionSnapshot?.schedule ?? null,
    });

    await this.repository.update(ctx.principal, workspaceId, parsed.data.expectedVersion, {
      status: report.isValid ? "VALIDATED" : "VALIDATION_FAILED",
      validationReport: report,
      changeSummary: report.isValid ? "Validation passed" : "Validation failed",
      requestId: ctx.requestId,
    });

    return report;
  }
}
