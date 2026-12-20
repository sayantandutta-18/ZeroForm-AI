/**
 * Disabled no-op AI provider adapter used when `AI_PROVIDER=none` or credentials are absent (CP-44).
 */

import {
  AiProviderError,
  assertServerOnlyAiContext,
  type AiGenerateStructuredRequest,
  type AiGenerateStructuredResponse,
  type AiModelAdapter,
  type AiProviderStatus,
} from "./ai.types.ts";

export class DisabledAiProviderAdapter implements AiModelAdapter {
  readonly providerName = "none";
  readonly modelName = "disabled";
  private readonly reason: string;

  constructor(reason = "AI provider is disabled or not configured on this server.") {
    this.reason = reason;
  }

  getStatus(): AiProviderStatus {
    return {
      provider: "none",
      configured: false,
      enabled: false,
      model: null,
    };
  }

  async generateStructuredJson(
    _request: AiGenerateStructuredRequest
  ): Promise<AiGenerateStructuredResponse> {
    assertServerOnlyAiContext();
    throw new AiProviderError("AI_DISABLED", 503, this.reason, { retryable: false });
  }
}
