/**
 * Server-side factory choosing configured AI provider adapter or safe disabled fallback (CP-44).
 */

import { getServerEnv } from "../env.ts";
import { DisabledAiProviderAdapter } from "./ai.disabled.ts";
import { DEFAULT_GEMINI_MODEL, GeminiAiProviderAdapter, type GeminiFetchFn } from "./ai.gemini.ts";
import {
  assertServerOnlyAiContext,
  type AiModelAdapter,
  type AiProviderStatus,
} from "./ai.types.ts";

export interface CreateAiProviderAdapterOptions {
  readonly provider?: "none" | "gemini";
  readonly geminiApiKey?: string;
  readonly model?: string;
  readonly timeoutMs?: number;
  readonly fetchFn?: GeminiFetchFn;
}

export function createAiProviderAdapter(
  options: CreateAiProviderAdapterOptions = {}
): AiModelAdapter {
  assertServerOnlyAiContext();
  const env = getServerEnv();
  const provider = options.provider ?? env.aiProvider;
  const apiKey = options.geminiApiKey ?? env.geminiApiKey;

  if (provider === "gemini" && apiKey) {
    return new GeminiAiProviderAdapter({
      apiKey,
      model: options.model ?? DEFAULT_GEMINI_MODEL,
      timeoutMs: options.timeoutMs,
      fetchFn: options.fetchFn,
    });
  }

  return new DisabledAiProviderAdapter(
    provider === "gemini"
      ? "Gemini provider selected without GEMINI_API_KEY configured."
      : "AI provider is disabled (AI_PROVIDER=none)."
  );
}

export function getSafeAiProviderStatus(
  adapter: AiModelAdapter = createAiProviderAdapter()
): AiProviderStatus {
  return adapter.getStatus();
}
