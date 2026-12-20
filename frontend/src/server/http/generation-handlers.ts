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
import type { WorkspaceIdRouteContext, WorkspaceRouteDependencies } from "./workspace-handlers.ts";

export function createWorkspaceGenerationHandlers(deps: WorkspaceRouteDependencies = {}) {
  const getServices =
    deps.getServices ?? (() => createServerServices(deps.adapter ? { adapter: deps.adapter } : {}));
  const resolvePrincipal = deps.resolvePrincipal ?? resolveRequestPrincipal;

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
      const workspaceId = await extractWorkspaceId(routeContext);
      const body = await parseJsonBody(request, generateScheduleRequestSchema);
      const result = await getServices().generation.generateScheduleResult(
        {
          principal: resolvePrincipal(request),
          requestId,
        },
        workspaceId,
        body
      );

      return apiSuccess(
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
      );
    }
  );

  return { POST };
}
