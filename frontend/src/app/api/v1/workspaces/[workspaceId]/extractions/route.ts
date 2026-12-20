import { createWorkspaceExtractionHandlers, sharedApiRateLimiter } from "@/server/http";

export const dynamic = "force-dynamic";

export const { POST } = createWorkspaceExtractionHandlers({
  rateLimiter: sharedApiRateLimiter,
});
