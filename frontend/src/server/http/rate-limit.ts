/**
 * Bounded in-process sliding-window rate limiter for ZeroForm AI endpoints (CP-40).
 * No external Redis/queue dependency; bounds memory via bucket pruning and caps
 * per-user / per-session triggers on AI, generation, mutation, and read routes.
 */

import { createHash } from "node:crypto";
import type { AccessPrincipal } from "../adapters/index.ts";
import { ServiceError } from "../services/index.ts";

export type RateLimitTier = "ai" | "generation" | "mutation" | "read";

export interface RateLimitPolicy {
  readonly tier: RateLimitTier;
  readonly maxRequests: number;
  readonly windowMs: number;
}

export const DEFAULT_RATE_LIMIT_POLICIES: Readonly<Record<RateLimitTier, RateLimitPolicy>> = {
  ai: { tier: "ai", maxRequests: 15, windowMs: 60_000 },
  generation: { tier: "generation", maxRequests: 12, windowMs: 60_000 },
  mutation: { tier: "mutation", maxRequests: 60, windowMs: 60_000 },
  read: { tier: "read", maxRequests: 120, windowMs: 60_000 },
};

export interface RateLimitDecision {
  readonly allowed: boolean;
  readonly tier: RateLimitTier;
  readonly limit: number;
  readonly remaining: number;
  readonly resetEpochSeconds: number;
  readonly retryAfterSeconds: number;
}

export interface ApiRateLimiter {
  consume(subjectKey: string, tier: RateLimitTier): RateLimitDecision;
  reset(): void;
}

export interface CreateRateLimiterOptions {
  readonly policies?: Partial<Record<RateLimitTier, RateLimitPolicy>>;
  readonly maxBuckets?: number;
  readonly now?: () => number;
}

const DEFAULT_MAX_BUCKETS = 2048;

export function resolveRateLimitSubject(request: Request, principal: AccessPrincipal): string {
  if (principal.isAuthenticated && principal.userId) {
    return `user:${principal.institutionId ?? "none"}:${principal.userId}`;
  }

  const sessionHeader = request.headers.get("x-session-id")?.trim();
  if (sessionHeader && /^[a-zA-Z0-9._-]{4,128}$/.test(sessionHeader)) {
    return `session:${sessionHeader}`;
  }

  const cookieHeader = request.headers.get("cookie")?.trim();
  if (cookieHeader) {
    const hash = createHash("sha256").update(cookieHeader).digest("hex").slice(0, 16);
    return `cookie:${hash}`;
  }

  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = request.headers.get("x-real-ip")?.trim();
  const ip = forwarded || realIp;
  if (ip) {
    return `ip:${ip.slice(0, 64)}`;
  }

  return principal.isDemoMode ? "demo:anonymous" : "anon:default";
}

export function buildRateLimitHeaders(decision: RateLimitDecision): Record<string, string> {
  return {
    "x-ratelimit-limit": String(decision.limit),
    "x-ratelimit-remaining": String(decision.remaining),
    "x-ratelimit-reset": String(decision.resetEpochSeconds),
    ...(decision.allowed ? {} : { "retry-after": String(decision.retryAfterSeconds) }),
  };
}

export function attachRateLimitHeaders(response: Response, decision: RateLimitDecision): Response {
  const headers = buildRateLimitHeaders(decision);
  for (const [key, value] of Object.entries(headers)) {
    response.headers.set(key, value);
  }
  return response;
}

export function createApiRateLimiter(options: CreateRateLimiterOptions = {}): ApiRateLimiter {
  const policies: Record<RateLimitTier, RateLimitPolicy> = {
    ...DEFAULT_RATE_LIMIT_POLICIES,
    ...options.policies,
  };
  const maxBuckets = Math.max(16, options.maxBuckets ?? DEFAULT_MAX_BUCKETS);
  const nowFn = options.now ?? (() => Date.now());
  const buckets = new Map<string, number[]>();

  function pruneOldestIfFull(windowMs: number, currentTime: number): void {
    if (buckets.size < maxBuckets) {
      return;
    }
    const cutoff = currentTime - windowMs;
    for (const [key, timestamps] of buckets.entries()) {
      const latest = timestamps[timestamps.length - 1] ?? 0;
      if (latest <= cutoff) {
        buckets.delete(key);
      }
    }
    while (buckets.size >= maxBuckets) {
      const oldestKey = buckets.keys().next().value;
      if (!oldestKey) break;
      buckets.delete(oldestKey);
    }
  }

  return {
    consume(subjectKey: string, tier: RateLimitTier): RateLimitDecision {
      const policy = policies[tier];
      const currentTime = nowFn();
      const bucketKey = `${tier}:${subjectKey}`;
      const cutoff = currentTime - policy.windowMs;

      const existing = buckets.get(bucketKey) ?? [];
      const active = existing.filter((ts) => ts > cutoff);

      if (active.length >= policy.maxRequests) {
        const oldestInWindow = active[0] ?? currentTime;
        const resetMs = oldestInWindow + policy.windowMs;
        const retryAfterSeconds = Math.max(1, Math.ceil((resetMs - currentTime) / 1000));
        buckets.set(bucketKey, active);
        return {
          allowed: false,
          tier,
          limit: policy.maxRequests,
          remaining: 0,
          resetEpochSeconds: Math.ceil(resetMs / 1000),
          retryAfterSeconds,
        };
      }

      if (!buckets.has(bucketKey)) {
        pruneOldestIfFull(policy.windowMs, currentTime);
      }
      active.push(currentTime);
      buckets.set(bucketKey, active);

      const oldestInWindow = active[0] ?? currentTime;
      return {
        allowed: true,
        tier,
        limit: policy.maxRequests,
        remaining: Math.max(0, policy.maxRequests - active.length),
        resetEpochSeconds: Math.ceil((oldestInWindow + policy.windowMs) / 1000),
        retryAfterSeconds: 0,
      };
    },

    reset(): void {
      buckets.clear();
    },
  };
}

export const sharedApiRateLimiter: ApiRateLimiter = createApiRateLimiter();

export function enforceApiRateLimit(
  rateLimiter: ApiRateLimiter,
  request: Request,
  principal: AccessPrincipal,
  tier: RateLimitTier
): RateLimitDecision {
  const subject = resolveRateLimitSubject(request, principal);
  const decision = rateLimiter.consume(subject, tier);
  if (!decision.allowed) {
    throw new ServiceError(
      "RATE_LIMITED",
      429,
      `Rate limit exceeded for '${tier}' operations. Retry after ${decision.retryAfterSeconds}s.`,
      [
        {
          ruleCode: `RATE_LIMIT_${tier.toUpperCase()}`,
          reason: `Limit of ${decision.limit} requests per window reached.`,
        },
      ],
      buildRateLimitHeaders(decision)
    );
  }
  return decision;
}
