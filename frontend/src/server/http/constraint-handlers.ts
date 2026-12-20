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
import type { WorkspaceIdRouteContext, WorkspaceRouteDependencies } from "./workspace-handlers.ts";

export function createWorkspaceConstraintHandlers(deps: WorkspaceRouteDependencies = {}) {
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

  const interpretPOST = withApiRoute<WorkspaceIdRouteContext>(
    async ({ request, requestId, routeContext }) => {
      const workspaceId = await extractWorkspaceId(routeContext);
      const body = await parseJsonBody(request, interpretConstraintRequestSchema);
      const result = await getServices().interpretation.interpretInstruction(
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

  const confirmPOST = withApiRoute<WorkspaceIdRouteContext>(
    async ({ request, requestId, routeContext }) => {
      const workspaceId = await extractWorkspaceId(routeContext);
      const body = await parseJsonBody(request, confirmConstraintRequestSchema);
      const result = await getServices().interpretation.confirmConstraint(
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

  return { interpretPOST, confirmPOST };
}
