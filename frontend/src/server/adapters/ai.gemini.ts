/**
 * Isolated Google Gemini REST provider adapter (CP-44).
 * Sends credentials strictly via `x-goog-api-key` header (never query strings),
 * bounds latency via AbortController, parses JSON responses safely, and redacts secrets.
 */

import {
  AiProviderError,
  assertServerOnlyAiContext,
  type AiGenerateStructuredRequest,
  type AiGenerateStructuredResponse,
  type AiModelAdapter,
  type AiProviderStatus,
} from "./ai.types.ts";

export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash" as const;
const DEFAULT_GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";
const DEFAULT_GEMINI_TIMEOUT_MS = 15_000;

export type GeminiFetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export interface GeminiAdapterOptions {
  readonly apiKey: string;
  readonly model?: string;
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  readonly fetchFn?: GeminiFetchFn;
}

interface GeminiCandidatePart {
  text?: string;
}

interface GeminiResponsePayload {
  candidates?: {
    content?: {
      parts?: GeminiCandidatePart[];
    };
  }[];
  error?: {
    message?: string;
    status?: string;
  };
}

function stripJsonFence(raw: string): string {
  const trimmed = raw.trim();
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return match ? match[1]!.trim() : trimmed;
}

export class GeminiAiProviderAdapter implements AiModelAdapter {
  readonly providerName = "gemini";
  readonly modelName: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly defaultTimeoutMs: number;
  private readonly fetchFn: GeminiFetchFn;

  constructor(options: GeminiAdapterOptions) {
    assertServerOnlyAiContext();
    const key = options.apiKey.trim();
    if (!key) {
      throw new AiProviderError("AI_NOT_CONFIGURED", 503, "Gemini API key is missing or empty.");
    }
    this.apiKey = key;
    this.modelName = options.model?.trim() || DEFAULT_GEMINI_MODEL;
    this.baseUrl = (options.baseUrl ?? DEFAULT_GEMINI_BASE_URL).replace(/\/+$/, "");
    this.defaultTimeoutMs = options.timeoutMs ?? DEFAULT_GEMINI_TIMEOUT_MS;
    this.fetchFn = options.fetchFn ?? ((url, init) => fetch(url, init));
  }

  getStatus(): AiProviderStatus {
    return {
      provider: "gemini",
      configured: true,
      enabled: true,
      model: this.modelName,
    };
  }

  async generateStructuredJson(
    request: AiGenerateStructuredRequest
  ): Promise<AiGenerateStructuredResponse> {
    assertServerOnlyAiContext();
    const startedAtMs = Date.now();
    const timeoutMs = Math.max(50, Math.min(60_000, request.timeoutMs ?? this.defaultTimeoutMs));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const parts: Record<string, unknown>[] = [{ text: request.userPrompt }];
    if (request.inlineData) {
      parts.push({
        inlineData: {
          mimeType: request.inlineData.mimeType,
          data: request.inlineData.base64Data,
        },
      });
    }

    const endpoint = `${this.baseUrl}/models/${encodeURIComponent(this.modelName)}:generateContent`;

    try {
      const response = await this.fetchFn(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": this.apiKey,
        },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: request.systemInstruction }],
          },
          contents: [
            {
              role: "user",
              parts,
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: request.temperature ?? 0.1,
            maxOutputTokens: request.maxOutputTokens ?? 2048,
          },
        }),
      });

      if (!response.ok) {
        const rawErr = await response.text().catch(() => "");
        if (response.status === 429) {
          throw new AiProviderError(
            "AI_RATE_LIMITED",
            429,
            "Gemini provider rate limit reached; retry shortly.",
            { retryable: true, knownSecrets: [this.apiKey] }
          );
        }
        throw new AiProviderError(
          "AI_PROVIDER_ERROR",
          502,
          `Gemini provider returned HTTP ${response.status}: ${rawErr.slice(0, 240)}`,
          {
            retryable: response.status >= 500,
            knownSecrets: [this.apiKey],
          }
        );
      }

      const payload = (await response.json()) as GeminiResponsePayload;
      const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
      if (!rawText.trim()) {
        throw new AiProviderError(
          "AI_INVALID_RESPONSE",
          502,
          "Gemini provider returned an empty response payload.",
          { retryable: false, knownSecrets: [this.apiKey] }
        );
      }

      const cleaned = stripJsonFence(rawText);
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(cleaned);
      } catch {
        throw new AiProviderError(
          "AI_INVALID_RESPONSE",
          502,
          "Gemini provider returned malformed JSON output.",
          { retryable: false, knownSecrets: [this.apiKey] }
        );
      }

      return {
        provider: this.providerName,
        model: this.modelName,
        rawText: cleaned,
        parsedJson,
        latencyMs: Math.max(1, Date.now() - startedAtMs),
      };
    } catch (error) {
      if (error instanceof AiProviderError) {
        throw error;
      }
      if (error instanceof Error && error.name === "AbortError") {
        throw new AiProviderError(
          "AI_TIMEOUT",
          504,
          `Gemini provider request timed out after ${timeoutMs}ms.`,
          { retryable: true, knownSecrets: [this.apiKey] }
        );
      }
      const message = error instanceof Error ? error.message : "Unknown provider network failure.";
      throw new AiProviderError("AI_PROVIDER_ERROR", 502, message, {
        retryable: true,
        knownSecrets: [this.apiKey],
      });
    } finally {
      clearTimeout(timer);
    }
  }
}
