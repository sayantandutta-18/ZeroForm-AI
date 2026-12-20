import { getDefaultPersistenceAdapter } from "@/server/adapters";
import { getSafeEnvSummary, getServerEnv } from "@/server/env";
import { apiSuccess, withApiRoute } from "@/server/http";

export const dynamic = "force-dynamic";

export const GET = withApiRoute(async ({ requestId }) => {
  const envSummary = getSafeEnvSummary(getServerEnv());
  const persistence = await getDefaultPersistenceAdapter().healthCheck();

  return apiSuccess(
    {
      status: "ok",
      service: "zeroform-ai-api",
      persistence,
      environment: envSummary,
    },
    { requestId }
  );
});
