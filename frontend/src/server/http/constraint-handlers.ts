/**
 * Thin Route Handler factories for workspace rule interpretation and confirmation (CP-35).
 */

import {
  confirmConstraintRequestSchema,
  interpretConstraintRequestSchema,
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

export function createWorkspaceConstraintHandlers(deps: WorkspaceRouteDependencies = {}) {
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

  const interpretPOST = withApiRoute<WorkspaceIdRouteContext>(
    async ({ request, requestId, routeContext }) => {
      const principal = resolvePrincipal(request);
      const limitDecision = enforceApiRateLimit(rateLimiter, request, principal, "ai");
      const workspaceId = await extractWorkspaceId(routeContext);
      const body = await parseJsonBody(request, interpretConstraintRequestSchema);
      const result = await getServices().interpretation.interpretInstruction(
        {
          principal,
          requestId,
        },
        workspaceId,
        body
      );
      return attachRateLimitHeaders(apiSuccess(result, { requestId }), limitDecision);
    }
  );

  const confirmPOST = withApiRoute<WorkspaceIdRouteContext>(
    async ({ request, requestId, routeContext }) => {
      const principal = resolvePrincipal(request);
      const limitDecision = enforceApiRateLimit(rateLimiter, request, principal, "mutation");
      const workspaceId = await extractWorkspaceId(routeContext);
      const body = await parseJsonBody(request, confirmConstraintRequestSchema);
      const result = await getServices().interpretation.confirmConstraint(
        {
          principal,
          requestId,
        },
        workspaceId,
        body
      );
      return attachRateLimitHeaders(apiSuccess(result, { requestId }), limitDecision);
    }
  );

  return { interpretPOST, confirmPOST };
}
