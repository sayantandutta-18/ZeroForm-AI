import { createWorkspaceConstraintHandlers, sharedApiRateLimiter } from "@/server/http";

export const dynamic = "force-dynamic";

const { interpretPOST } = createWorkspaceConstraintHandlers({
  rateLimiter: sharedApiRateLimiter,
});

export const POST = interpretPOST;
