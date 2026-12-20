/**
 * Thin Route Handler factories for import provenance inspection, user record
 * review/correction, and applying reviewed import batches (CP-50).
 */

import { z } from "zod";
import {
  correctExtractionRecordRequestSchema,
  uuidSchema,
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

export interface ExtractionRecordRouteContext {
  params: Promise<{ workspaceId: string; recordId: string }>;
}

const applyBatchBodySchema = z.strictObject({
  expectedVersion: z.number().int().min(1),
  batchId: uuidSchema,
});

const recordParamSchema = z.strictObject({
  workspaceId: uuidSchema,
  recordId: uuidSchema,
});

export function createWorkspaceProvenanceHandlers(deps: WorkspaceRouteDependencies = {}) {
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

  const GET = withApiRoute<WorkspaceIdRouteContext>(
    async ({ request, requestId, routeContext }) => {
      const principal = resolvePrincipal(request);
      const limitDecision = enforceApiRateLimit(rateLimiter, request, principal, "read");
      const workspaceId = await extractWorkspaceId(routeContext);
      const result = await getServices().provenance.getProvenance(
        { principal, requestId },
        workspaceId
      );
      return attachRateLimitHeaders(apiSuccess(result, { requestId }), limitDecision);
    }
  );

  const POST = withApiRoute<WorkspaceIdRouteContext>(
    async ({ request, requestId, routeContext }) => {
      const principal = resolvePrincipal(request);
      const limitDecision = enforceApiRateLimit(rateLimiter, request, principal, "mutation");
      const workspaceId = await extractWorkspaceId(routeContext);
      const body = await parseJsonBody(request, applyBatchBodySchema);
      const result = await getServices().provenance.applyReviewedBatch(
        { principal, requestId },
        workspaceId,
        body
      );
      return attachRateLimitHeaders(apiSuccess(result, { requestId }), limitDecision);
    }
  );

  return { GET, POST };
}

export function createExtractionRecordHandlers(deps: WorkspaceRouteDependencies = {}) {
  const getServices =
    deps.getServices ?? (() => createServerServices(deps.adapter ? { adapter: deps.adapter } : {}));
  const resolvePrincipal = deps.resolvePrincipal ?? resolveRequestPrincipal;
  const rateLimiter = deps.rateLimiter ?? createApiRateLimiter();

  const PATCH = withApiRoute<ExtractionRecordRouteContext>(
    async ({ request, requestId, routeContext }) => {
      const principal = resolvePrincipal(request);
      const limitDecision = enforceApiRateLimit(rateLimiter, request, principal, "mutation");
      const params = await routeContext.params;
      const parsedParams = validateWithSchema(recordParamSchema, params);
      if (!parsedParams.ok) {
        throw new ServiceError(
          "VALIDATION_FAILED",
          422,
          parsedParams.message,
          parsedParams.details
        );
      }

      const body = await parseJsonBody(request, correctExtractionRecordRequestSchema);
      const result = await getServices().provenance.reviewRecord(
        { principal, requestId },
        parsedParams.data.workspaceId,
        parsedParams.data.recordId,
        body
      );
      return attachRateLimitHeaders(apiSuccess(result, { requestId }), limitDecision);
    }
  );

  return { PATCH };
}
