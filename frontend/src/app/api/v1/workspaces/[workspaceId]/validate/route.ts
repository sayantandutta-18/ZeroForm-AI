import { createWorkspaceValidationHandlers, sharedApiRateLimiter } from "@/server/http";

export const dynamic = "force-dynamic";

export const { POST } = createWorkspaceValidationHandlers({
  rateLimiter: sharedApiRateLimiter,
});
