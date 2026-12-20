/**
 * HTTP API response, request parsing, and workspace Route Handler factories (CP-32 / CP-33).
 */

export {
  apiError,
  apiSuccess,
  assertRequestSizeWithinLimit,
  handleApiError,
  parseJsonBody,
  resolveRequestId,
  resolveRequestPrincipal,
  withApiRoute,
} from "./api-response.ts";

export {
  DEFAULT_RATE_LIMIT_POLICIES,
  attachRateLimitHeaders,
  buildRateLimitHeaders,
  createApiRateLimiter,
  enforceApiRateLimit,
  resolveRateLimitSubject,
  sharedApiRateLimiter,
  type ApiRateLimiter,
  type CreateRateLimiterOptions,
  type RateLimitDecision,
  type RateLimitPolicy,
  type RateLimitTier,
} from "./rate-limit.ts";

export {
  createWorkspaceItemHandlers,
  createWorkspacesCollectionHandlers,
  type WorkspaceIdRouteContext,
  type WorkspaceRouteDependencies,
} from "./workspace-handlers.ts";

export { createWorkspaceImportHandlers } from "./import-handlers.ts";

export { createWorkspaceConstraintHandlers } from "./constraint-handlers.ts";

export { createWorkspaceExtractionHandlers } from "./extraction-handlers.ts";

export { createWorkspaceValidationHandlers } from "./validation-handlers.ts";

export { createWorkspaceGenerationHandlers } from "./generation-handlers.ts";

export { createWorkspaceExportHandlers } from "./export-handlers.ts";

export { createHealthHandlers } from "./health-handlers.ts";

export {
  createExtractionRecordHandlers,
  createWorkspaceProvenanceHandlers,
  type ExtractionRecordRouteContext,
} from "./provenance-handlers.ts";
