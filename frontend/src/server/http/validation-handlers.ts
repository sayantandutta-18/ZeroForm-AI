/**
 * Thin Route Handler factory for deterministic workspace validation (CP-37).
 */

import {
  validateWithSchema,
  validateWorkspaceRequestSchema,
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

export function createWorkspaceValidationHandlers(deps: WorkspaceRouteDependencies = {}) {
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
      const body = await parseJsonBody(request, validateWorkspaceRequestSchema);
      const result = await getServices().validation.validateWorkspaceResult(
        {
          principal: resolvePrincipal(request),
          requestId,
        },
        workspaceId,
        body
      );
      return apiSuccess(result, { requestId });
    }
  );

  return { POST };
}
