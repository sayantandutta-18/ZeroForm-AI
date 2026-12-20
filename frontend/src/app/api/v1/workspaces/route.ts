import { createWorkspacesCollectionHandlers, sharedApiRateLimiter } from "@/server/http";

export const dynamic = "force-dynamic";

export const { GET, POST } = createWorkspacesCollectionHandlers({
  rateLimiter: sharedApiRateLimiter,
});
