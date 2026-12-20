import { createWorkspaceProvenanceHandlers, sharedApiRateLimiter } from "@/server/http";

export const dynamic = "force-dynamic";

export const { GET, POST } = createWorkspaceProvenanceHandlers({
  rateLimiter: sharedApiRateLimiter,
});
