/**
 * Thin Route Handler factory for `/api/v1/health` (CP-32 / CP-44).
 * Returns safe runtime diagnostics and never leaks secrets or credentials.
 */

import { getDefaultPersistenceAdapter, getSafeAiProviderStatus } from "../adapters/index.ts";
import { getSafeEnvSummary, getServerEnv } from "../env.ts";
import { getAiFeatureAvailability, getDataHandlingDisclosure } from "../services/index.ts";
import { apiSuccess, withApiRoute } from "./api-response.ts";

export function createHealthHandlers() {
  const GET = withApiRoute(async ({ requestId }) => {
    const envSummary = getSafeEnvSummary(getServerEnv());
    const persistence = await getDefaultPersistenceAdapter().healthCheck();
    const aiStatus = getSafeAiProviderStatus();

    return apiSuccess(
      {
        status: "ok",
        service: "zeroform-ai-api",
        persistence,
        ai: {
          ...aiStatus,
          capabilities: getAiFeatureAvailability(aiStatus),
        },
        environment: envSummary,
        dataHandling: getDataHandlingDisclosure(envSummary, aiStatus),
      },
      { requestId }
    );
  });

  return { GET };
}
