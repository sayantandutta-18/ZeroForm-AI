/**
 * Explicit AI availability & graceful degradation metadata (CP-48).
 * Ensures core workflows (sample data, CSV import, manual entry, deterministic validation,
 * generation, and exports) never fail when AI is disabled or unavailable.
 */

import { AiProviderError, type AiProviderStatus } from "../adapters/index.ts";

export interface AiFeatureAvailability {
  readonly available: boolean;
  readonly status: "available" | "unavailable" | "degraded_deterministic" | "always_available";
  readonly fallbackPaths: readonly string[];
  readonly label: string;
}

export interface AiFeatureAvailabilitySummary {
  readonly documentExtraction: AiFeatureAvailability;
  readonly ruleInterpretation: AiFeatureAvailability;
  readonly deterministicValidation: AiFeatureAvailability;
  readonly deterministicGeneration: AiFeatureAvailability;
  readonly deterministicExports: AiFeatureAvailability;
}

export function getAiFeatureAvailability(aiStatus: AiProviderStatus): AiFeatureAvailabilitySummary {
  const aiReady = aiStatus.enabled && aiStatus.configured;

  return {
    documentExtraction: {
      available: aiReady,
      status: aiReady ? "available" : "unavailable",
      fallbackPaths: ["csv_import", "sample_dataset", "manual_entry"],
      label: aiReady
        ? `AI document extraction ready (${aiStatus.provider}${aiStatus.model ? ` / ${aiStatus.model}` : ""}).`
        : "AI document extraction is unavailable; use CSV import, sample templates, or manual entry.",
    },
    ruleInterpretation: {
      available: aiReady,
      status: aiReady ? "available" : "degraded_deterministic",
      fallbackPaths: ["deterministic_rule_parser", "template_constraints", "manual_entry"],
      label: aiReady
        ? `AI rule interpreter ready (${aiStatus.provider}${aiStatus.model ? ` / ${aiStatus.model}` : ""}).`
        : "AI rule interpreter unavailable; deterministic rule parser fallback is active.",
    },
    deterministicValidation: {
      available: true,
      status: "always_available",
      fallbackPaths: [],
      label: "Deterministic rule validation is always available (no AI required).",
    },
    deterministicGeneration: {
      available: true,
      status: "always_available",
      fallbackPaths: [],
      label: "Bounded deterministic solver generation is always available (no AI required).",
    },
    deterministicExports: {
      available: true,
      status: "always_available",
      fallbackPaths: [],
      label: "Deterministic CSV, ICS, and print exports are always available (no AI required).",
    },
  };
}

export function isAiUnavailableError(error: unknown): boolean {
  return (
    error instanceof AiProviderError &&
    (error.code === "AI_DISABLED" || error.code === "AI_NOT_CONFIGURED")
  );
}
