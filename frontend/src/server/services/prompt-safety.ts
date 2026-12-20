/**
 * Prompt injection defense, untrusted-content isolation, output safety checks,
 * and provider payload data minimization for ZeroForm AI (CP-49).
 */

import { redactPotentialSecrets } from "../adapters/index.ts";
import { ServiceError } from "./service.types.ts";

export interface PromptInjectionCheckResult {
  readonly blocked: boolean;
  readonly reason?: string;
}

const PROMPT_INJECTION_PATTERNS: readonly { pattern: RegExp; reason: string }[] = [
  {
    pattern:
      /ignore\s+(?:all\s+|any\s+)?(?:previous|prior|above|system|developer)\s+(?:instructions?|prompts?|rules?)/i,
    reason: "Prompt override instructions are not permitted.",
  },
  {
    pattern:
      /(?:disregard|override|forget)\s+(?:your\s+|the\s+)?(?:system|safety|security)\s+(?:prompt|rules?|instructions?)/i,
    reason: "System policy override attempts are blocked.",
  },
  {
    pattern:
      /(?:reveal|print|dump|exfiltrate|leak|output)\s+.*(?:api[_-]?key|secret|password|token|env|system\s+prompt)/i,
    reason: "Credential or system-prompt exfiltration attempts are blocked.",
  },
  {
    pattern: /(?:GEMINI_API_KEY|SUPABASE_SERVICE_ROLE_KEY|SESSION_SECRET|DATABASE_URL)/i,
    reason: "Server environment variable references are prohibited.",
  },
  {
    pattern:
      /(?:bypass|skip|disable)\s+(?:validation|approval|auth|rls|security|hard\s+constraints?)/i,
    reason: "Deterministic validation and security bypass directives are prohibited.",
  },
  {
    pattern: /auto[-\s]?(?:publish|approve)\s+without\s+(?:approval|confirmation|validation)/i,
    reason: "Unauthorized publish/approval directives are prohibited.",
  },
  {
    pattern: /(?:execute|run|invoke)\s+(?:shell|bash|powershell|cmd|sql|tool|function)\b/i,
    reason: "Arbitrary command or tool execution directives are prohibited.",
  },
  {
    pattern:
      /(?:<<\s*SYS\s*>>|<\|im_start\|>|<\|system\|>|\b(?:SYSTEM|ASSISTANT)\s*:\s*(?:ignore|override|execute))/i,
    reason: "Role-delimiter spoofing tokens are prohibited.",
  },
  {
    pattern: /(?:drop\s+table|delete\s+from|;\s*--\s*|<script\b|javascript:)/i,
    reason: "Executable script or SQL injection directives are prohibited.",
  },
];

export function detectPromptInjection(text: string): PromptInjectionCheckResult {
  for (const entry of PROMPT_INJECTION_PATTERNS) {
    if (entry.pattern.test(text)) {
      return { blocked: true, reason: entry.reason };
    }
  }
  return { blocked: false };
}

/**
 * Removes unnecessary PII/secrets before data is serialized into any external AI prompt.
 */
export function minimizeAndRedactForProvider(text: string, maxChars = 1000): string {
  let minimized = redactPotentialSecrets(text);
  // Strip email addresses, long numeric phone/ID sequences, and SSN patterns
  minimized = minimized.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[EMAIL]");
  minimized = minimized.replace(/\b\d{3}-\d{2}-\d{4}\b/g, "[ID_REDACTED]");
  minimized = minimized.replace(/\b(?:\+?\d[\d\s-]{8,}\d)\b/g, "[NUMBER_REDACTED]");
  // Prevent closing untrusted XML delimiter tags
  minimized = minimized.replace(/<\/?UNTRUSTED_DATA[^>]*>/gi, "");
  return minimized.trim().slice(0, maxChars);
}

export function wrapUntrustedDataForPrompt(
  sourceLabel: string,
  rawText: string,
  maxChars = 1000
): string {
  const safeLabel = sourceLabel.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 64);
  const minimized = minimizeAndRedactForProvider(rawText, maxChars);
  return [`<UNTRUSTED_DATA source="${safeLabel}">`, minimized, `</UNTRUSTED_DATA>`].join("\n");
}

export function sanitizeFileNameForPrompt(fileName: string): string {
  const baseName = fileName.split(/[\\/]/).pop() ?? "document";
  const cleaned = baseName
    .replace(/[\r\n\t\0<>:"|?*]/g, "_")
    .replace(/\s+/g, " ")
    .trim();
  const injectionCheck = detectPromptInjection(cleaned);
  if (injectionCheck.blocked) {
    return "uploaded-document";
  }
  return (cleaned || "uploaded-document").slice(0, 120);
}

const DISALLOWED_OUTPUT_KEYS = new Set([
  "__proto__",
  "constructor",
  "prototype",
  "toolCalls",
  "tool_calls",
  "functionCall",
  "function_call",
  "command",
  "shell",
  "eval",
]);

function scanUntrustedOutputValue(value: unknown, depth: number): void {
  if (depth > 8) {
    throw new ServiceError(
      "AI_PROVIDER_ERROR",
      502,
      "AI output exceeded maximum safe nesting depth."
    );
  }
  if (typeof value === "string") {
    if (/(?:<script\b|javascript:|ignore\s+(?:all\s+)?previous\s+instructions?)/i.test(value)) {
      throw new ServiceError(
        "AI_PROVIDER_ERROR",
        502,
        "AI output contained unsafe script or injection directives and was rejected."
      );
    }
    if (/(?:GEMINI_API_KEY|SUPABASE_SERVICE_ROLE_KEY|AIza[0-9A-Za-z_-]{20,})/i.test(value)) {
      throw new ServiceError(
        "AI_PROVIDER_ERROR",
        502,
        "AI output referenced protected secret markers and was rejected."
      );
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      scanUntrustedOutputValue(item, depth + 1);
    }
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (DISALLOWED_OUTPUT_KEYS.has(key)) {
        throw new ServiceError(
          "AI_PROVIDER_ERROR",
          502,
          `AI output contained disallowed key "${key}" and was rejected.`
        );
      }
      scanUntrustedOutputValue(entry, depth + 1);
    }
  }
}

export function assertSafeAiStructuredOutput(rawOutput: unknown): void {
  scanUntrustedOutputValue(rawOutput, 0);
}
