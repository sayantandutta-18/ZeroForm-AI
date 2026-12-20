import { createWorkspaceImportHandlers, sharedApiRateLimiter } from "@/server/http";

export const dynamic = "force-dynamic";

export const { POST } = createWorkspaceImportHandlers({
  rateLimiter: sharedApiRateLimiter,
});
