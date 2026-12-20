/**
 * Runtime abuse controls for bounded timeouts and safe retry semantics (CP-40).
 * Non-idempotent mutations and deterministic validation/conflict errors (4xx) are never retried.
 */

import { ServiceError, mapDomainErrorToServiceError } from "./service.types.ts";

export const DEFAULT_AI_TIMEOUT_MS = 15_000;

export interface SafeRetryOptions {
  readonly idempotent: boolean;
  readonly maxAttempts?: number;
  readonly baseDelayMs?: number;
  readonly maxDelayMs?: number;
  readonly sleep?: (ms: number) => Promise<void>;
}

const RETRYABLE_ERROR_CODES = new Set(["RATE_LIMITED", "SERVICE_UNAVAILABLE", "AI_PROVIDER_ERROR"]);

export function isRetryableServiceError(error: unknown): boolean {
  const mapped = mapDomainErrorToServiceError(error);
  if (mapped.statusCode === 409 || mapped.statusCode === 413 || mapped.statusCode === 415) {
    return false;
  }
  if (mapped.statusCode >= 400 && mapped.statusCode < 500 && mapped.statusCode !== 429) {
    return false;
  }
  return (
    mapped.statusCode === 429 ||
    mapped.statusCode === 502 ||
    mapped.statusCode === 503 ||
    mapped.statusCode === 504 ||
    RETRYABLE_ERROR_CODES.has(mapped.code)
  );
}

export async function runWithTimeout<T>(
  operation: Promise<T> | (() => Promise<T>),
  timeoutMs: number,
  timeoutMessage = "Upstream operation exceeded the allowed runtime timeout."
): Promise<T> {
  const boundedMs = Math.max(10, Math.min(60_000, timeoutMs));
  let timer: ReturnType<typeof setTimeout> | undefined;

  const targetPromise = typeof operation === "function" ? operation() : operation;

  try {
    return await Promise.race([
      targetPromise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new ServiceError("SERVICE_UNAVAILABLE", 504, timeoutMessage, undefined, {
              "retry-after": "5",
            })
          );
        }, boundedMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    if (typeof timer === "object" && "unref" in timer && typeof timer.unref === "function") {
      timer.unref();
    }
  });
}

export async function executeWithSafeRetry<T>(
  operation: () => Promise<T>,
  options: SafeRetryOptions
): Promise<T> {
  if (!options.idempotent) {
    return operation();
  }

  const maxAttempts = Math.max(1, Math.min(4, options.maxAttempts ?? 2));
  const baseDelayMs = Math.max(5, options.baseDelayMs ?? 50);
  const maxDelayMs = Math.max(baseDelayMs, options.maxDelayMs ?? 1000);
  const sleep = options.sleep ?? defaultSleep;

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt >= maxAttempts || !isRetryableServiceError(error)) {
        throw error;
      }

      const mapped = mapDomainErrorToServiceError(error);
      const retryAfterHeader = mapped.headers?.["retry-after"];
      const retryAfterMs = retryAfterHeader ? Number(retryAfterHeader) * 1000 : NaN;
      const exponentialMs = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
      const delayMs =
        Number.isFinite(retryAfterMs) && retryAfterMs > 0
          ? Math.min(maxDelayMs, retryAfterMs)
          : exponentialMs;

      await sleep(delayMs);
    }
  }

  throw lastError;
}
