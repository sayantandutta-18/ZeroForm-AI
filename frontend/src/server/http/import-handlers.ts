/**
 * Thin Route Handler factory for `/api/v1/workspaces/[workspaceId]/imports` (CP-34).
 * Accepts both JSON CSV payloads and `multipart/form-data` file uploads with size/type guards.
 */

import { z } from "zod";
import { SCHEMA_LIMITS, validateWithSchema, workspaceIdParamSchema } from "../schemas.ts";
import { ServiceError, createServerServices } from "../services/index.ts";
import {
  apiSuccess,
  parseJsonBody,
  readRequestBytesWithinLimit,
  resolveRequestPrincipal,
  withApiRoute,
} from "./api-response.ts";
import { attachRateLimitHeaders, createApiRateLimiter, enforceApiRateLimit } from "./rate-limit.ts";
import type { WorkspaceIdRouteContext, WorkspaceRouteDependencies } from "./workspace-handlers.ts";

const rawCsvJsonBodySchema = z.strictObject({
  expectedVersion: z.number().int().min(1),
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(128),
  content: z.string(),
});

async function parseImportPayload(request: Request): Promise<unknown> {
  const maxMultipartBytes = SCHEMA_LIMITS.maxCsvBytes + 262_144;
  const rawContentType = request.headers.get("content-type") ?? "";
  const contentType = rawContentType.toLowerCase();
  if (contentType.includes("multipart/form-data")) {
    const boundedBody = await readRequestBytesWithinLimit(request, maxMultipartBytes);
    let formData: FormData;
    try {
      const normalizedBytes = Uint8Array.from(boundedBody);
      formData = await new Response(normalizedBytes, {
        headers: { "content-type": rawContentType },
      }).formData();
    } catch {
      throw new ServiceError("BAD_REQUEST", 400, "Malformed multipart form-data upload.");
    }

    const file = formData.get("file");
    const expectedVersionRaw = formData.get("expectedVersion");
    if (!(file instanceof File)) {
      throw new ServiceError("VALIDATION_FAILED", 422, "Form field 'file' is required.");
    }
    if (file.size > SCHEMA_LIMITS.maxCsvBytes) {
      throw new ServiceError(
        "FILE_TOO_LARGE",
        413,
        `Uploaded file exceeds maximum allowed size of ${SCHEMA_LIMITS.maxCsvBytes} bytes.`
      );
    }

    const expectedVersion = Number(expectedVersionRaw);
    if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
      throw new ServiceError(
        "VALIDATION_FAILED",
        422,
        "Form field 'expectedVersion' must be a positive integer."
      );
    }

    let textContent: string;
    try {
      const fileBytes = new Uint8Array(await file.arrayBuffer());
      textContent = new TextDecoder("utf-8", { fatal: true }).decode(fileBytes);
    } catch {
      throw new ServiceError(
        "UNSUPPORTED_MEDIA_TYPE",
        415,
        "Uploaded CSV file must contain valid UTF-8 text."
      );
    }

    return {
      expectedVersion,
      fileName: file.name || "upload.csv",
      mimeType: file.type || "text/csv",
      content: textContent,
    };
  }

  return parseJsonBody(request, rawCsvJsonBodySchema, {
    maxBytes: SCHEMA_LIMITS.maxCsvBytes + 65536,
  });
}

export function createWorkspaceImportHandlers(deps: WorkspaceRouteDependencies = {}) {
  const getServices =
    deps.getServices ?? (() => createServerServices(deps.adapter ? { adapter: deps.adapter } : {}));
  const resolvePrincipal = deps.resolvePrincipal ?? resolveRequestPrincipal;
  const rateLimiter = deps.rateLimiter ?? createApiRateLimiter();

  const POST = withApiRoute<WorkspaceIdRouteContext>(
    async ({ request, requestId, routeContext }) => {
      const principal = resolvePrincipal(request);
      const limitDecision = enforceApiRateLimit(rateLimiter, request, principal, "mutation");

      const params = await routeContext.params;
      const paramCheck = validateWithSchema(workspaceIdParamSchema, params);
      if (!paramCheck.ok) {
        throw new ServiceError("VALIDATION_FAILED", 422, paramCheck.message, paramCheck.details);
      }

      const payload = await parseImportPayload(request);
      const result = await getServices().imports.importCsvPreview(
        {
          principal,
          requestId,
        },
        paramCheck.data.workspaceId,
        payload
      );

      return attachRateLimitHeaders(apiSuccess(result, { requestId, status: 201 }), limitDecision);
    }
  );

  return { POST };
}
