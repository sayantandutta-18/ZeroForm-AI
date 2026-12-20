import { createWorkspaceConstraintHandlers, sharedApiRateLimiter } from "@/server/http";

export const dynamic = "force-dynamic";

const { confirmPOST } = createWorkspaceConstraintHandlers({
  rateLimiter: sharedApiRateLimiter,
});

export const POST = confirmPOST;
