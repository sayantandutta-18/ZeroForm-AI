import { createWorkspaceGenerationHandlers, sharedApiRateLimiter } from "@/server/http";

export const dynamic = "force-dynamic";

export const { POST } = createWorkspaceGenerationHandlers({
  rateLimiter: sharedApiRateLimiter,
});
