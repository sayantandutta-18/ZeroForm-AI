import { getPublicEnv } from "@/lib/env.public";
import { getSafeEnvSummary, getServerEnv } from "@/lib/env.server";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const publicEnv = getPublicEnv();
  const safeRuntime = getSafeEnvSummary(getServerEnv());

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            CP-05 Baseline
          </p>
          <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
            {publicEnv.demoMode ? "Local Demo Mode" : "Configured Mode"}
          </span>
        </div>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">{publicEnv.appName}</h1>
        <p className="mt-2 text-sm text-slate-600">
          Environment contract validated. Persistence: {safeRuntime.persistenceProvider}; AI provider:{" "}
          {safeRuntime.aiProvider}.
        </p>
      </div>
    </main>
  );
}
