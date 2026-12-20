/**
 * Thin Route Handler factories for `/api/v1/workspaces` CRUD endpoints (CP-33).
 * Delegates all business rules and ownership checks to `WorkspaceService`.
 */

import type { AccessPrincipal, PersistenceAdapter } from "../adapters/index.ts";
import {
  autosaveWorkspaceRequestSchema,
  createWorkspaceRequestSchema,
  listWorkspacesQuerySchema,
  validateWithSchema,
  workspaceIdParamSchema,
} from "../schemas.ts";
import {
  ServiceError,
  createServerServices,
  type ServerServicesContainer,
  type ServiceContext,
} from "../services/index.ts";
import {
  apiSuccess,
  parseJsonBody,
  resolveRequestPrincipal,
  withApiRoute,
} from "./api-response.ts";
import {
  attachRateLimitHeaders,
  createApiRateLimiter,
  enforceApiRateLimit,
  type ApiRateLimiter,
} from "./rate-limit.ts";

export interface WorkspaceRouteDependencies {
  getServices?: () => ServerServicesContainer;
  resolvePrincipal?: (request: Request) => AccessPrincipal;
  adapter?: PersistenceAdapter;
  rateLimiter?: ApiRateLimiter;
}

export interface WorkspaceIdRouteContext {
  params: Promise<{ workspaceId: string }>;
}

function resolveHandlerDeps(deps: WorkspaceRouteDependencies) {
  const getServices =
    deps.getServices ?? (() => createServerServices(deps.adapter ? { adapter: deps.adapter } : {}));
  const resolvePrincipal = deps.resolvePrincipal ?? resolveRequestPrincipal;
  const rateLimiter = deps.rateLimiter ?? createApiRateLimiter();
  return { getServices, resolvePrincipal, rateLimiter };
}

function buildServiceContext(
  request: Request,
  requestId: string,
  resolvePrincipal: (request: Request) => AccessPrincipal
): ServiceContext {
  return {
    principal: resolvePrincipal(request),
    requestId,
  };
}

export function createWorkspacesCollectionHandlers(deps: WorkspaceRouteDependencies = {}) {
  const { getServices, resolvePrincipal, rateLimiter } = resolveHandlerDeps(deps);

  const GET = withApiRoute(async ({ request, requestId }) => {
    const ctx = buildServiceContext(request, requestId, resolvePrincipal);
    const limitDecision = enforceApiRateLimit(rateLimiter, request, ctx.principal, "read");

    const url = new URL(request.url);
    const rawQuery: Record<string, string> = {};
    url.searchParams.forEach((value, key) => {
      rawQuery[key] = value;
    });

    const queryCheck = validateWithSchema(listWorkspacesQuerySchema, rawQuery);
    if (!queryCheck.ok) {
      throw new ServiceError("VALIDATION_FAILED", 422, queryCheck.message, queryCheck.details);
    }

    const workspaces = await getServices().workspaces.listWorkspaces(ctx, {
      workflowKind: queryCheck.data.workflowKind,
      status: queryCheck.data.status,
      includeArchived: queryCheck.data.includeArchived === "true",
    });

    return attachRateLimitHeaders(apiSuccess({ workspaces }, { requestId }), limitDecision);
  });

  const POST = withApiRoute(async ({ request, requestId }) => {
    const ctx = buildServiceContext(request, requestId, resolvePrincipal);
    const limitDecision = enforceApiRateLimit(rateLimiter, request, ctx.principal, "mutation");
    const body = await parseJsonBody(request, createWorkspaceRequestSchema);
    const created = await getServices().workspaces.createWorkspace(ctx, body);

    return attachRateLimitHeaders(apiSuccess(created, { requestId, status: 201 }), limitDecision);
  });

  return { GET, POST };
}

export function createWorkspaceItemHandlers(deps: WorkspaceRouteDependencies = {}) {
  const { getServices, resolvePrincipal, rateLimiter } = resolveHandlerDeps(deps);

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
      const ctx = buildServiceContext(request, requestId, resolvePrincipal);
      const limitDecision = enforceApiRateLimit(rateLimiter, request, ctx.principal, "read");
      const workspaceId = await extractWorkspaceId(routeContext);
      const result = await getServices().workspaces.getWorkspace(ctx, workspaceId);
      return attachRateLimitHeaders(apiSuccess(result, { requestId }), limitDecision);
    }
  );

  const PATCH = withApiRoute<WorkspaceIdRouteContext>(
    async ({ request, requestId, routeContext }) => {
      const ctx = buildServiceContext(request, requestId, resolvePrincipal);
      const limitDecision = enforceApiRateLimit(rateLimiter, request, ctx.principal, "mutation");
      const workspaceId = await extractWorkspaceId(routeContext);
      const body = await parseJsonBody(request, autosaveWorkspaceRequestSchema);
      const updated = await getServices().workspaces.saveDraft(ctx, workspaceId, body);
      return attachRateLimitHeaders(apiSuccess(updated, { requestId }), limitDecision);
    }
  );

  const DELETE = withApiRoute<WorkspaceIdRouteContext>(
    async ({ request, requestId, routeContext }) => {
      const ctx = buildServiceContext(request, requestId, resolvePrincipal);
      const limitDecision = enforceApiRateLimit(rateLimiter, request, ctx.principal, "mutation");
      const workspaceId = await extractWorkspaceId(routeContext);
      await getServices().workspaces.deleteWorkspace(ctx, workspaceId);
      return attachRateLimitHeaders(
        apiSuccess({ deleted: true, workspaceId }, { requestId }),
        limitDecision
      );
    }
  );

  return { GET, PATCH, DELETE };
}
