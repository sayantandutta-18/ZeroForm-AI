/**
 * Standardized API response envelopes, request-ID propagation, JSON body parsing,
 * and safe public error mapping for all Next.js Route Handlers (CP-32).
 */

import { randomUUID } from "node:crypto";
import type { z } from "zod";
import {
  DOMAIN_CONTRACT_VERSION,
  type ApiErrorCode,
  type ApiErrorDetail,
  type ApiErrorResponse,
  type ApiSuccessResponse,
} from "../types.ts";
import type { AccessPrincipal } from "../adapters/index.ts";
import { getServerEnv } from "../env.ts";
import { validateWithSchema } from "../schemas.ts";
import { ServiceError, mapDomainErrorToServiceError } from "../services/index.ts";

const DEFAULT_MAX_JSON_BYTES = 2 * 1024 * 1024;
const SAFE_REQUEST_ID_REGEX = /^[a-zA-Z0-9._-]{1,128}$/;

const ERROR_STATUS_MAP: Record<ApiErrorCode, number> = {
  BAD_REQUEST: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VERSION_CONFLICT: 409,
  FILE_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  VALIDATION_FAILED: 422,
  CONSTRAINT_VIOLATION: 422,
  RATE_LIMITED: 429,
  AI_PROVIDER_ERROR: 502,
  SERVICE_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
};

export function resolveRequestId(request?: Request): string {
  const incoming = request?.headers.get("x-request-id")?.trim();
  if (incoming && SAFE_REQUEST_ID_REGEX.test(incoming)) {
    return incoming;
  }
  return randomUUID();
}

function buildBaseHeaders(requestId: string, extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  headers.set("x-request-id", requestId);
  if (!headers.has("cache-control")) {
    headers.set("cache-control", "no-store");
  }
  if (!headers.has("x-content-type-options")) {
    headers.set("x-content-type-options", "nosniff");
  }
  if (!headers.has("x-frame-options")) {
    headers.set("x-frame-options", "DENY");
  }
  if (!headers.has("referrer-policy")) {
    headers.set("referrer-policy", "no-referrer");
  }
  if (!headers.has("content-security-policy")) {
    headers.set("content-security-policy", "default-src 'none'; frame-ancestors 'none'");
  }
  return headers;
}

export function apiSuccess<TData>(
  data: TData,
  options: { requestId?: string; status?: number; headers?: HeadersInit } = {}
): Response {
  const requestId = options.requestId ?? randomUUID();
  const body: ApiSuccessResponse<TData> = {
    data,
    meta: {
      requestId,
      contractVersion: DOMAIN_CONTRACT_VERSION,
    },
  };

  return Response.json(body, {
    status: options.status ?? 200,
    headers: buildBaseHeaders(requestId, options.headers),
  });
}

export function apiError(
  code: ApiErrorCode,
  message: string,
  options: {
    requestId?: string;
    status?: number;
    details?: readonly ApiErrorDetail[];
    headers?: HeadersInit;
  } = {}
): Response {
  const requestId = options.requestId ?? randomUUID();
  const status = options.status ?? ERROR_STATUS_MAP[code];
  const body: ApiErrorResponse = {
    error: {
      code,
      message,
      ...(options.details && options.details.length > 0 ? { details: options.details } : {}),
      requestId,
    },
  };

  return Response.json(body, {
    status,
    headers: buildBaseHeaders(requestId, options.headers),
  });
}

export function assertRequestSizeWithinLimit(request: Request, maxBytes: number): void {
  const contentLengthHeader = request.headers.get("content-length");
  if (!contentLengthHeader) {
    return;
  }
  const declaredLength = Number(contentLengthHeader);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new ServiceError(
      "FILE_TOO_LARGE",
      413,
      `Request payload exceeds maximum allowed size of ${maxBytes} bytes.`
    );
  }
}

export async function readRequestBytesWithinLimit(
  request: Request,
  maxBytes: number
): Promise<Uint8Array> {
  assertRequestSizeWithinLimit(request, maxBytes);

  if (!request.body) {
    return new Uint8Array(0);
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value || value.byteLength === 0) {
        continue;
      }
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new ServiceError(
          "FILE_TOO_LARGE",
          413,
          `Request payload exceeds maximum allowed size of ${maxBytes} bytes.`
        );
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof ServiceError) {
      throw error;
    }
    throw new ServiceError("BAD_REQUEST", 400, "Unable to read request body.");
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

export async function parseJsonBody<TData>(
  request: Request,
  schema: z.ZodType<TData>,
  options: { maxBytes?: number } = {}
): Promise<TData> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_JSON_BYTES;
  const rawBytes = await readRequestBytesWithinLimit(request, maxBytes);

  let rawText: string;
  try {
    rawText = new TextDecoder("utf-8", { fatal: true }).decode(rawBytes);
  } catch {
    throw new ServiceError("BAD_REQUEST", 400, "Request body must be valid UTF-8 JSON.");
  }

  if (rawText.trim().length === 0) {
    throw new ServiceError("BAD_REQUEST", 400, "Request body cannot be empty.");
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new ServiceError("BAD_REQUEST", 400, "Request body must be valid JSON.");
  }

  const validated = validateWithSchema(schema, parsedJson);
  if (!validated.ok) {
    throw new ServiceError("VALIDATION_FAILED", 422, validated.message, validated.details);
  }

  return validated.data;
}

export function handleApiError(error: unknown, requestId: string): Response {
  const mapped = mapDomainErrorToServiceError(error);
  if (mapped.code === "INTERNAL_ERROR") {
    const errorName = error instanceof Error ? error.name : "UnknownError";
    console.error(`[api:${requestId}] unhandled internal error (${errorName})`);
    return apiError(
      "INTERNAL_ERROR",
      "An unexpected internal error occurred. Use requestId for diagnostics.",
      { requestId, status: 500 }
    );
  }

  return apiError(mapped.code, mapped.message, {
    requestId,
    status: mapped.statusCode,
    details: mapped.details,
    headers: mapped.headers,
  });
}

export function resolveRequestPrincipal(_request: Request): AccessPrincipal {
  const env = getServerEnv();
  if (env.demoMode) {
    return {
      isAuthenticated: false,
      isDemoMode: true,
    };
  }
  return {
    isAuthenticated: false,
    isDemoMode: false,
  };
}

export function withApiRoute(
  handler: (context: { request: Request; requestId: string }) => Promise<Response>
): (request: Request) => Promise<Response>;
export function withApiRoute<TContext>(
  handler: (context: {
    request: Request;
    requestId: string;
    routeContext: TContext;
  }) => Promise<Response>
): (request: Request, routeContext: TContext) => Promise<Response>;
export function withApiRoute<TContext = undefined>(
  handler: (context: {
    request: Request;
    requestId: string;
    routeContext: TContext;
  }) => Promise<Response>
): (request: Request, routeContext?: TContext) => Promise<Response> {
  return async (request: Request, routeContext?: TContext): Promise<Response> => {
    const requestId = resolveRequestId(request);
    try {
      const response = await handler({
        request,
        requestId,
        routeContext: routeContext as TContext,
      });
      if (!response.headers.has("x-request-id")) {
        response.headers.set("x-request-id", requestId);
      }
      return response;
    } catch (error) {
      return handleApiError(error, requestId);
    }
  };
}
