/**
 * Constraint rule interpretation and human-confirmation service (CP-31; extended in CP-35 / CP-46).
 * AI proposals always enter as `pending_confirmation` and never apply automatically.
 */

import { randomUUID } from "node:crypto";
import type { ConstraintRule, Uuid } from "@/types";
import type { WorkspaceRepository } from "../repositories/index.ts";
import {
  confirmConstraintRequestSchema,
  interpretConstraintRequestSchema,
  validateWithSchema,
} from "../schemas.ts";
import {
  ServiceError,
  assertServerOnlyServiceContext,
  type AiInterpreterPort,
  type ServiceContext,
} from "./service.types.ts";

export class InterpretationService {
  private readonly repository: WorkspaceRepository;
  private readonly aiInterpreter?: AiInterpreterPort;

  constructor(repository: WorkspaceRepository, aiInterpreter?: AiInterpreterPort) {
    this.repository = repository;
    this.aiInterpreter = aiInterpreter;
  }

  async interpretInstruction(
    ctx: ServiceContext,
    workspaceId: Uuid,
    rawInput: unknown
  ): Promise<{ proposedConstraints: readonly ConstraintRule[]; usedAiProvider: boolean }> {
    assertServerOnlyServiceContext();
    const parsed = validateWithSchema(interpretConstraintRequestSchema, rawInput);
    if (!parsed.ok) {
      throw new ServiceError("VALIDATION_FAILED", 422, parsed.message, parsed.details);
    }

    const { workspace } = await this.repository.getById(ctx.principal, workspaceId);
    if (workspace.currentVersion !== parsed.data.expectedVersion) {
      throw new ServiceError(
        "VERSION_CONFLICT",
        409,
        `Workspace "${workspaceId}" version conflict.`
      );
    }

    if (this.aiInterpreter) {
      const proposals = await this.aiInterpreter.interpretInstruction({
        workspaceId: workspace.id,
        workflowKind: workspace.workflowKind,
        instruction: parsed.data.instruction,
      });
      return {
        proposedConstraints: proposals.map((rule) => ({
          ...rule,
          confirmationStatus: "pending_confirmation",
          confirmedBy: null,
          confirmedAt: null,
        })),
        usedAiProvider: true,
      };
    }

    const fallbackRule: ConstraintRule = {
      id: randomUUID(),
      workspaceId: workspace.id,
      workflowKind: workspace.workflowKind,
      code: "CUSTOM_RULE_PROPOSAL",
      category: "custom",
      label: parsed.data.instruction.slice(0, 120),
      severity: "soft",
      weight: 10,
      parameters: { rawInstruction: parsed.data.instruction },
      sourceType: "manual",
      sourceText: parsed.data.instruction,
      confidence: 0.75,
      confirmationStatus: "pending_confirmation",
      confirmedBy: null,
      confirmedAt: null,
      isEnabled: false,
    };

    return {
      proposedConstraints: [fallbackRule],
      usedAiProvider: false,
    };
  }

  async confirmConstraint(
    ctx: ServiceContext,
    workspaceId: Uuid,
    rawInput: unknown
  ): Promise<readonly ConstraintRule[]> {
    assertServerOnlyServiceContext();
    const parsed = validateWithSchema(confirmConstraintRequestSchema, rawInput);
    if (!parsed.ok) {
      throw new ServiceError("VALIDATION_FAILED", 422, parsed.message, parsed.details);
    }

    const { workspace, currentVersionSnapshot } = await this.repository.getById(
      ctx.principal,
      workspaceId
    );
    const existing = currentVersionSnapshot?.constraints ?? [];
    const found = existing.find((item) => item.id === parsed.data.constraintId);
    if (!found) {
      throw new ServiceError(
        "NOT_FOUND",
        404,
        `Constraint "${parsed.data.constraintId}" was not found.`
      );
    }

    const now = new Date().toISOString();
    const nextConstraints: ConstraintRule[] = existing.map((item) =>
      item.id === parsed.data.constraintId
        ? {
            ...item,
            confirmationStatus: parsed.data.confirmationStatus,
            confirmedBy: workspace.ownerUserId,
            confirmedAt: now,
            isEnabled: parsed.data.isEnabled ?? parsed.data.confirmationStatus === "confirmed",
          }
        : item
    );

    const updated = await this.repository.update(
      ctx.principal,
      workspaceId,
      parsed.data.expectedVersion,
      {
        constraints: nextConstraints,
        changeSummary: `Constraint ${parsed.data.constraintId} ${parsed.data.confirmationStatus}`,
        requestId: ctx.requestId,
      }
    );

    return updated.currentVersionSnapshot?.constraints ?? nextConstraints;
  }
}
