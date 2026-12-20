import { createWorkspaceItemHandlers, sharedApiRateLimiter } from "@/server/http";

export const dynamic = "force-dynamic";

export const { GET, PATCH, DELETE } = createWorkspaceItemHandlers({
  rateLimiter: sharedApiRateLimiter,
});
