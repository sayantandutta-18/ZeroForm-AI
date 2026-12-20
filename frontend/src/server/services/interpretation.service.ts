/**
 * Constraint rule interpretation and human-confirmation service (CP-35).
 * Converts typed instructions into structured proposals; never auto-applies unconfirmed rules,
 * blocks prompt-injection attempts, and flags ambiguous/unsupported instructions explicitly.
 */

import { randomUUID } from "node:crypto";
import type { ConstraintRule, JsonObject, Uuid, WorkflowKind } from "@/types";
import type { WorkspaceRepository } from "../repositories/index.ts";
import {
  confirmConstraintRequestSchema,
  interpretConstraintRequestSchema,
  validateWithSchema,
} from "../schemas.ts";
import { isAiUnavailableError } from "./ai-fallback.ts";
import { detectPromptInjection } from "./prompt-safety.ts";
import { DEFAULT_AI_TIMEOUT_MS, runWithTimeout } from "./runtime-guards.ts";
import {
  ServiceError,
  assertServerOnlyServiceContext,
  type AiInterpreterPort,
  type ServiceContext,
} from "./service.types.ts";
import { detectRuleContradictions } from "./structured-interpretation.ts";

export type RuleInterpretationStatus = "proposed" | "ambiguous" | "contradictory" | "unsupported";

export interface InterpretConstraintResult {
  workspaceId: Uuid;
  workspaceVersion: number;
  interpretationStatus: RuleInterpretationStatus;
  requiresConfirmation: true;
  inputMode?: "text" | "voice";
  proposedConstraints: readonly ConstraintRule[];
  clarificationPrompt?: string;
  unsupportedReason?: string;
  contradictionReason?: string;
  conflictingConstraintIds?: readonly Uuid[];
  usedAiProvider: boolean;
  aiFeatureAvailable: boolean;
  fallbackNotice?: string;
}

export interface ConfirmConstraintResult {
  workspaceId: Uuid;
  workspaceVersion: number;
  constraints: readonly ConstraintRule[];
}

const UNSUPPORTED_INSTRUCTION_PATTERNS: readonly { pattern: RegExp; reason: string }[] = [
  {
    pattern: /\b(?:infer|guess|predict)\s+.*(?:gender|religion|caste|race|ethnicity|photo)\b/i,
    reason:
      "Inferring protected or sensitive personal attributes is explicitly prohibited by ZeroForm AI policy.",
  },
  {
    pattern: /\b(?:scrape|login\s+to|sync\s+erp|external\s+portal)\b/i,
    reason: "External ERP scraping or portal integrations are out of scope.",
  },
  {
    pattern: /\b(?:grade|score)\s+(?:[a-z]+\s+){0,2}(?:exam|essay|assignment|paper)s?\b/i,
    reason: "Academic grading is unsupported; ZeroForm AI manages scheduling and allocation only.",
  },
];

const AMBIGUOUS_PATTERNS: readonly RegExp[] = [
  /^(?:make\s+it\s+better|optimize\s+everything|fix\s+it|do\s+your\s+best|keep\s+things\s+balanced)\.?$/i,
  /\b(?:somehow|maybe|nice|good|better|fair|reasonable)\b/i,
];

function detectUnsupportedInstruction(instruction: string): string | null {
  for (const entry of UNSUPPORTED_INSTRUCTION_PATTERNS) {
    if (entry.pattern.test(instruction)) {
      return entry.reason;
    }
  }
  return null;
}

function buildDeterministicProposal(
  workspaceId: Uuid,
  workflowKind: WorkflowKind,
  instruction: string
): {
  status: RuleInterpretationStatus;
  rule: ConstraintRule;
  clarificationPrompt?: string;
} {
  const lower = instruction.toLowerCase();
  const numberMatch = instruction.match(/\b(\d+(?:\.\d+)?)\b/);
  const numericValue = numberMatch ? Number(numberMatch[1]) : undefined;

  let code = "CUSTOM_RULE_PROPOSAL";
  let category = "custom";
  let severity: "hard" | "soft" = "soft";
  let parameters: JsonObject = { rawInstruction: instruction };
  let confidence = 0.82;

  if (workflowKind === "course-planner" && /credit/.test(lower) && numericValue !== undefined) {
    code = /min/.test(lower) ? "MIN_CREDITS_LIMIT" : "MAX_CREDITS_LIMIT";
    category = "credits";
    severity = "hard";
    parameters = { limit: numericValue };
    confidence = 0.9;
  } else if (/capacity|oversized|seat/.test(lower) && /room|hall|fit/.test(lower)) {
    code = "ROOM_CAPACITY_FIT";
    category = "capacity";
    severity = "hard";
    parameters = { strict: true };
    confidence = 0.9;
  } else if (
    workflowKind === "student-arrangement" &&
    /team|group|pod/.test(lower) &&
    numericValue !== undefined
  ) {
    code = /min/.test(lower) ? "TEAM_MIN_SIZE" : "TEAM_MAX_SIZE";
    category = "team_size";
    severity = "hard";
    parameters = { size: numericValue };
    confidence = 0.88;
  } else if (workflowKind === "exam-seating" && /(?:alternate|cohort|gap|blocked)/.test(lower)) {
    code = /blocked/.test(lower) ? "NO_BLOCKED_SEAT" : "COHORT_ALTERNATION";
    category = "separation";
    severity = "hard";
    parameters = { minimumGap: numericValue ?? 1 };
    confidence = 0.9;
  } else if (
    workflowKind === "teacher-schedule" &&
    /(?:consecutive|workload|hours|availability)/.test(lower)
  ) {
    code = /consecutive/.test(lower) ? "MAX_CONSECUTIVE_HOURS" : "FACULTY_WORKLOAD_LIMIT";
    category = "workload";
    severity = "hard";
    parameters = numericValue !== undefined ? { hours: numericValue } : { strict: true };
    confidence = 0.88;
  } else if (
    AMBIGUOUS_PATTERNS.some((p) => p.test(instruction)) ||
    instruction.split(/\s+/).length < 4
  ) {
    confidence = 0.45;
    return {
      status: "ambiguous",
      clarificationPrompt:
        "Please specify the exact target resource, numeric bound, or hard/soft requirement before confirming this rule.",
      rule: {
        id: randomUUID(),
        workspaceId,
        workflowKind,
        code: "AMBIGUOUS_RULE_PROPOSAL",
        category: "clarification_needed",
        label: instruction.slice(0, 120),
        severity: "soft",
        weight: 5,
        parameters: { rawInstruction: instruction },
        sourceType: "manual",
        sourceText: instruction,
        confidence,
        confirmationStatus: "pending_confirmation",
        confirmedBy: null,
        confirmedAt: null,
        isEnabled: false,
      },
    };
  }

  return {
    status: "proposed",
    rule: {
      id: randomUUID(),
      workspaceId,
      workflowKind,
      code,
      category,
      label: instruction.slice(0, 120),
      severity,
      ...(severity === "soft" ? { weight: 10 } : {}),
      parameters,
      sourceType: "manual",
      sourceText: instruction,
      confidence,
      confirmationStatus: "pending_confirmation",
      confirmedBy: null,
      confirmedAt: null,
      isEnabled: false,
    },
  };
}

export class InterpretationService {
  private readonly repository: WorkspaceRepository;
  private readonly aiInterpreter?: AiInterpreterPort;
  private readonly aiTimeoutMs: number;

  constructor(
    repository: WorkspaceRepository,
    aiInterpreter?: AiInterpreterPort,
    aiTimeoutMs: number = DEFAULT_AI_TIMEOUT_MS
  ) {
    this.repository = repository;
    this.aiInterpreter = aiInterpreter;
    this.aiTimeoutMs = aiTimeoutMs;
  }

  async interpretInstruction(
    ctx: ServiceContext,
    workspaceId: Uuid,
    rawInput: unknown
  ): Promise<InterpretConstraintResult> {
    assertServerOnlyServiceContext();
    const parsed = validateWithSchema(interpretConstraintRequestSchema, rawInput);
    if (!parsed.ok) {
      throw new ServiceError("VALIDATION_FAILED", 422, parsed.message, parsed.details);
    }

    const inputMode = parsed.data.inputMode ?? "text";
    const transcriptConfidence = parsed.data.transcriptConfidence;
    const instruction =
      inputMode === "voice"
        ? parsed.data.instruction.replace(/\s+/g, " ").trim()
        : parsed.data.instruction.trim();
    const injectionCheck = detectPromptInjection(instruction);
    if (injectionCheck.blocked) {
      throw new ServiceError(
        "VALIDATION_FAILED",
        422,
        "Instruction contains disallowed override or unsafe directives and was rejected.",
        [
          {
            field: "instruction",
            ruleCode: "UNSAFE_INSTRUCTION",
            reason:
              injectionCheck.reason ??
              "Prompt injection or policy-bypass directives are not permitted.",
          },
        ]
      );
    }

    const { workspace, currentVersionSnapshot } = await this.repository.getById(
      ctx.principal,
      workspaceId,
      "write"
    );
    if (workspace.currentVersion !== parsed.data.expectedVersion) {
      throw new ServiceError(
        "VERSION_CONFLICT",
        409,
        `Workspace "${workspaceId}" version conflict.`
      );
    }

    const unsupportedReason = detectUnsupportedInstruction(instruction);
    if (unsupportedReason) {
      return {
        workspaceId: workspace.id,
        workspaceVersion: workspace.currentVersion,
        interpretationStatus: "unsupported",
        requiresConfirmation: true,
        proposedConstraints: [],
        unsupportedReason,
        usedAiProvider: false,
        aiFeatureAvailable: Boolean(this.aiInterpreter),
      };
    }

    let interpretationStatus: RuleInterpretationStatus = "proposed";
    let clarificationPrompt: string | undefined;
    let proposedConstraints: ConstraintRule[];
    let usedAiProvider = false;
    let aiFeatureAvailable = Boolean(this.aiInterpreter);
    let fallbackNotice: string | undefined;

    if (this.aiInterpreter) {
      try {
        const interpreter = this.aiInterpreter;
        const aiProposals = await runWithTimeout(
          () =>
            interpreter.interpretInstruction({
              workspaceId: workspace.id,
              workflowKind: workspace.workflowKind,
              instruction,
            }),
          this.aiTimeoutMs,
          `AI rule interpretation timed out after ${this.aiTimeoutMs}ms.`
        );
        usedAiProvider = true;
        proposedConstraints = aiProposals.map((rule) => ({
          ...rule,
          workspaceId: workspace.id,
          workflowKind: workspace.workflowKind,
          confirmationStatus: "pending_confirmation",
          confirmedBy: null,
          confirmedAt: null,
          isEnabled: false,
        }));
        if (proposedConstraints.some((r) => (r.confidence ?? 0) < 0.6)) {
          interpretationStatus = "ambiguous";
          clarificationPrompt =
            "One or more interpreted rules have low confidence and require explicit confirmation.";
        }
      } catch (error) {
        if (!isAiUnavailableError(error)) {
          throw error;
        }
        aiFeatureAvailable = false;
        fallbackNotice =
          "AI rule interpreter unavailable; parsed rule deterministically for manual confirmation.";
        const deterministic = buildDeterministicProposal(
          workspace.id,
          workspace.workflowKind,
          instruction
        );
        interpretationStatus = deterministic.status;
        clarificationPrompt = deterministic.clarificationPrompt;
        proposedConstraints = [deterministic.rule];
      }
    } else {
      fallbackNotice =
        "AI rule interpreter is disabled; deterministic rule parser active (confirmation required).";
      const deterministic = buildDeterministicProposal(
        workspace.id,
        workspace.workflowKind,
        instruction
      );
      interpretationStatus = deterministic.status;
      clarificationPrompt = deterministic.clarificationPrompt;
      proposedConstraints = [deterministic.rule];
    }

    if (inputMode === "voice" && transcriptConfidence !== undefined && transcriptConfidence < 0.7) {
      interpretationStatus = "ambiguous";
      clarificationPrompt =
        "Voice transcript confidence is low; please review and edit the text before confirming.";
    }

    const existingConstraints = currentVersionSnapshot?.constraints ?? [];
    const contradiction = detectRuleContradictions({
      instruction,
      proposedRules: proposedConstraints,
      existingConstraints,
    });
    if (contradiction.isContradictory) {
      return {
        workspaceId: workspace.id,
        workspaceVersion: workspace.currentVersion,
        interpretationStatus: "contradictory",
        requiresConfirmation: true,
        proposedConstraints: [],
        contradictionReason: contradiction.reason,
        conflictingConstraintIds: contradiction.conflictingConstraintIds,
        clarificationPrompt:
          contradiction.reason ??
          "Resolve the contradiction with existing rules or specify non-conflicting bounds.",
        usedAiProvider,
        aiFeatureAvailable,
        ...(fallbackNotice ? { fallbackNotice } : {}),
      };
    }

    const updated = await this.repository.update(
      ctx.principal,
      workspace.id,
      parsed.data.expectedVersion,
      {
        constraints: [...existingConstraints, ...proposedConstraints],
        changeSummary: `Proposed ${proposedConstraints.length} pending constraint rule(s)`,
        requestId: ctx.requestId,
      }
    );

    return {
      workspaceId: updated.workspace.id,
      workspaceVersion: updated.workspace.currentVersion,
      interpretationStatus,
      requiresConfirmation: true,
      inputMode,
      proposedConstraints,
      ...(clarificationPrompt ? { clarificationPrompt } : {}),
      usedAiProvider,
      aiFeatureAvailable,
      ...(fallbackNotice ? { fallbackNotice } : {}),
    };
  }

  async confirmConstraint(
    ctx: ServiceContext,
    workspaceId: Uuid,
    rawInput: unknown
  ): Promise<ConfirmConstraintResult> {
    assertServerOnlyServiceContext();
    const parsed = validateWithSchema(confirmConstraintRequestSchema, rawInput);
    if (!parsed.ok) {
      throw new ServiceError("VALIDATION_FAILED", 422, parsed.message, parsed.details);
    }

    const { workspace, currentVersionSnapshot } = await this.repository.getById(
      ctx.principal,
      workspaceId,
      "write"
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

    return {
      workspaceId: updated.workspace.id,
      workspaceVersion: updated.workspace.currentVersion,
      constraints: updated.currentVersionSnapshot?.constraints ?? nextConstraints,
    };
  }
}
