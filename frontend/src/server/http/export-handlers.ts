/**
 * Thin Route Handler factory for deterministic workspace exports (CP-39).
 */

import { z } from "zod";
import {
  createExportRequestSchema,
  exportFormatSchema,
  validateWithSchema,
  workspaceIdParamSchema,
} from "../schemas.ts";
import { ServiceError, createServerServices } from "../services/index.ts";
import {
  apiSuccess,
  parseJsonBody,
  resolveRequestPrincipal,
  withApiRoute,
} from "./api-response.ts";
import { attachRateLimitHeaders, createApiRateLimiter, enforceApiRateLimit } from "./rate-limit.ts";
import type { WorkspaceIdRouteContext, WorkspaceRouteDependencies } from "./workspace-handlers.ts";

const exportQuerySchema = z.strictObject({
  format: exportFormatSchema,
  expectedVersion: z.coerce.number().int().min(1),
  download: z.enum(["true", "false", "1", "0"]).optional(),
});

export function createWorkspaceExportHandlers(deps: WorkspaceRouteDependencies = {}) {
  const getServices =
    deps.getServices ?? (() => createServerServices(deps.adapter ? { adapter: deps.adapter } : {}));
  const resolvePrincipal = deps.resolvePrincipal ?? resolveRequestPrincipal;
  const rateLimiter = deps.rateLimiter ?? createApiRateLimiter();

  async function extractWorkspaceId(routeContext: WorkspaceIdRouteContext): Promise<string> {
    const params = await routeContext.params;
    const parsed = validateWithSchema(workspaceIdParamSchema, params);
    if (!parsed.ok) {
      throw new ServiceError("VALIDATION_FAILED", 422, parsed.message, parsed.details);
    }
    return parsed.data.workspaceId;
  }

  const POST = withApiRoute<WorkspaceIdRouteContext>(
    async ({ request, requestId, routeContext }) => {
      const principal = resolvePrincipal(request);
      const limitDecision = enforceApiRateLimit(rateLimiter, request, principal, "mutation");
      const workspaceId = await extractWorkspaceId(routeContext);
      const body = await parseJsonBody(request, createExportRequestSchema);
      const artifact = await getServices().exports.exportWorkspace(
        {
          principal,
          requestId,
        },
        workspaceId,
        body
      );
      return attachRateLimitHeaders(apiSuccess(artifact, { requestId }), limitDecision);
    }
  );

  const GET = withApiRoute<WorkspaceIdRouteContext>(
    async ({ request, requestId, routeContext }) => {
      const principal = resolvePrincipal(request);
      const limitDecision = enforceApiRateLimit(rateLimiter, request, principal, "read");
      const workspaceId = await extractWorkspaceId(routeContext);
      const url = new URL(request.url);
      const rawQuery = Object.fromEntries(url.searchParams.entries());
      const parsedQuery = validateWithSchema(exportQuerySchema, rawQuery);
      if (!parsedQuery.ok) {
        throw new ServiceError("VALIDATION_FAILED", 422, parsedQuery.message, parsedQuery.details);
      }

      const artifact = await getServices().exports.exportWorkspace(
        {
          principal,
          requestId,
        },
        workspaceId,
        {
          format: parsedQuery.data.format,
          expectedVersion: parsedQuery.data.expectedVersion,
        }
      );

      const shouldDownload =
        parsedQuery.data.download === "true" || parsedQuery.data.download === "1";
      if (!shouldDownload) {
        return attachRateLimitHeaders(apiSuccess(artifact, { requestId }), limitDecision);
      }

      const safeFileName = artifact.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
      const disposition =
        artifact.format === "print"
          ? `inline; filename="${safeFileName}"`
          : `attachment; filename="${safeFileName}"`;

      const csp =
        artifact.format === "print"
          ? "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"
          : "default-src 'none'; frame-ancestors 'none'";

      return attachRateLimitHeaders(
        new Response(artifact.content, {
          status: 200,
          headers: {
            "content-type": artifact.mimeType,
            "content-disposition": disposition,
            "x-content-type-options": "nosniff",
            "x-frame-options": "DENY",
            "referrer-policy": "no-referrer",
            "content-security-policy": csp,
            "cache-control": "no-store",
            "x-request-id": requestId,
          },
        }),
        limitDecision
      );
    }
  );

  return { POST, GET };
}
