import { createExtractionRecordHandlers, sharedApiRateLimiter } from "@/server/http";

export const dynamic = "force-dynamic";

export const { PATCH } = createExtractionRecordHandlers({
  rateLimiter: sharedApiRateLimiter,
});
