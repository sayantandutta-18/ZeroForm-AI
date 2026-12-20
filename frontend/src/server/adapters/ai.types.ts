/**
 * Server-only AI provider abstraction contracts (CP-44).
 * Isolates model requests/responses and redacts credentials from all errors/statuses.
 */

export type AiProviderErrorCode =
  | "AI_DISABLED"
  | "AI_NOT_CONFIGURED"
  | "AI_RATE_LIMITED"
  | "AI_TIMEOUT"
  | "AI_INVALID_RESPONSE"
  | "AI_PROVIDER_ERROR";

export interface AiProviderStatus {
  readonly provider: "none" | "gemini" | "mock";
  readonly configured: boolean;
  readonly enabled: boolean;
  readonly model: string | null;
}

export interface AiGenerateStructuredRequest {
  readonly systemInstruction: string;
  readonly userPrompt: string;
  readonly inlineData?: {
    readonly mimeType: string;
    readonly base64Data: string;
  };
  readonly maxOutputTokens?: number;
  readonly temperature?: number;
  readonly timeoutMs?: number;
}

export interface AiGenerateStructuredResponse {
  readonly provider: string;
  readonly model: string;
  readonly rawText: string;
  readonly parsedJson: unknown;
  readonly latencyMs: number;
}

export interface AiModelAdapter {
  readonly providerName: string;
  readonly modelName: string;
  getStatus(): AiProviderStatus;
  generateStructuredJson(
    request: AiGenerateStructuredRequest
  ): Promise<AiGenerateStructuredResponse>;
}

const SECRET_PATTERNS: readonly RegExp[] = [
  /AIza[0-9A-Za-z_-]{20,}/g,
  /(?:api[_-]?key|x-goog-api-key|authorization|bearer|secret|token)\s*[:=]\s*[^\s,;]+/gi,
];

export function redactPotentialSecrets(
  message: string,
  knownSecrets: readonly string[] = []
): string {
  let sanitized = message;
  for (const secret of knownSecrets) {
    if (secret.length >= 6) {
      sanitized = sanitized.split(secret).join("[REDACTED]");
    }
  }
  for (const pattern of SECRET_PATTERNS) {
    sanitized = sanitized.replace(pattern, "[REDACTED]");
  }
  return sanitized;
}

export class AiProviderError extends Error {
  readonly code: AiProviderErrorCode;
  readonly statusCode: number;
  readonly retryable: boolean;

  constructor(
    code: AiProviderErrorCode,
    statusCode: number,
    message: string,
    options: { retryable?: boolean; knownSecrets?: readonly string[] } = {}
  ) {
    super(redactPotentialSecrets(message, options.knownSecrets));
    this.name = "AiProviderError";
    this.code = code;
    this.statusCode = statusCode;
    this.retryable = options.retryable ?? false;
  }
}

export function assertServerOnlyAiContext(): void {
  if (typeof window !== "undefined") {
    throw new AiProviderError(
      "AI_DISABLED",
      403,
      "AI provider adapters are strictly server-only and cannot run in a browser."
    );
  }
}
