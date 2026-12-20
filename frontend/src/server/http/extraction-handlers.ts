/**
 * Thin Route Handler factory for `/api/v1/workspaces/[workspaceId]/extractions` (CP-36).
 */

import { z } from "zod";
import { SCHEMA_LIMITS, validateWithSchema, workspaceIdParamSchema } from "../schemas.ts";
import {
  ServiceError,
  createServerServices,
  type DocumentExtractionUploadInput,
} from "../services/index.ts";
import {
  apiSuccess,
  parseJsonBody,
  resolveRequestPrincipal,
  withApiRoute,
} from "./api-response.ts";
import type { WorkspaceIdRouteContext, WorkspaceRouteDependencies } from "./workspace-handlers.ts";

const jsonDocumentExtractionSchema = z.strictObject({
  expectedVersion: z.number().int().min(1),
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(128),
  base64Content: z.string().min(1),
});

async function parseExtractionUpload(request: Request): Promise<DocumentExtractionUploadInput> {
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (contentType.includes("multipart/form-data")) {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      throw new ServiceError("BAD_REQUEST", 400, "Malformed multipart document upload.");
    }

    const file = formData.get("file");
    const expectedVersionRaw = formData.get("expectedVersion");
    if (!(file instanceof File)) {
      throw new ServiceError("VALIDATION_FAILED", 422, "Form field 'file' is required.");
    }
    if (file.size > SCHEMA_LIMITS.maxDocumentBytes) {
      throw new ServiceError(
        "FILE_TOO_LARGE",
        413,
        `Uploaded document exceeds maximum allowed size of ${SCHEMA_LIMITS.maxDocumentBytes} bytes.`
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

    const arrayBuffer = await file.arrayBuffer();
    return {
      expectedVersion,
      fileName: file.name || "document.pdf",
      mimeType: file.type || "application/octet-stream",
      bytes: new Uint8Array(arrayBuffer),
    };
  }

  const maxJsonWithBase64 = Math.ceil(SCHEMA_LIMITS.maxDocumentBytes * 1.4) + 8192;
  const parsed = await parseJsonBody(request, jsonDocumentExtractionSchema, {
    maxBytes: maxJsonWithBase64,
  });

  const buffer = Buffer.from(parsed.base64Content, "base64");
  return {
    expectedVersion: parsed.expectedVersion,
    fileName: parsed.fileName,
    mimeType: parsed.mimeType,
    bytes: new Uint8Array(buffer),
  };
}

export function createWorkspaceExtractionHandlers(deps: WorkspaceRouteDependencies = {}) {
  const getServices =
    deps.getServices ?? (() => createServerServices(deps.adapter ? { adapter: deps.adapter } : {}));
  const resolvePrincipal = deps.resolvePrincipal ?? resolveRequestPrincipal;

  const POST = withApiRoute<WorkspaceIdRouteContext>(
    async ({ request, requestId, routeContext }) => {
      const params = await routeContext.params;
      const paramCheck = validateWithSchema(workspaceIdParamSchema, params);
      if (!paramCheck.ok) {
        throw new ServiceError("VALIDATION_FAILED", 422, paramCheck.message, paramCheck.details);
      }

      const upload = await parseExtractionUpload(request);
      const result = await getServices().extractions.extractDocument(
        {
          principal: resolvePrincipal(request),
          requestId,
        },
        paramCheck.data.workspaceId,
        upload
      );

      const status = result.extractionStatus === "ai_unavailable_fallback" ? 200 : 201;
      return apiSuccess(result, { requestId, status });
    }
  );

  return { POST };
}
