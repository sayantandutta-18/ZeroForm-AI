/**
 * Thin Route Handler factory for bounded schedule generation (CP-38).
 */

import {
  generateScheduleRequestSchema,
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

export function createWorkspaceGenerationHandlers(deps: WorkspaceRouteDependencies = {}) {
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
      const limitDecision = enforceApiRateLimit(rateLimiter, request, principal, "generation");
      const workspaceId = await extractWorkspaceId(routeContext);
      const body = await parseJsonBody(request, generateScheduleRequestSchema);
      const result = await getServices().generation.generateScheduleResult(
        {
          principal,
          requestId,
        },
        workspaceId,
        body
      );

      return attachRateLimitHeaders(
        apiSuccess(
          {
            workspaceId: result.workspaceId,
            workspaceVersion: result.workspaceVersion,
            status: result.status,
            generationStatus: result.generationStatus,
            progress: result.progress,
            schedule: result.schedule,
            validationReport: result.validationReport,
            warnings: result.warnings,
          },
          { requestId }
        ),
        limitDecision
      );
    }
  );

  return { POST };
}
