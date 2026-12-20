import type { Metadata } from "next";
import { WorkspaceDashboard } from "@/components/dashboard/WorkspaceDashboard";
import { buildDashboardViewModel } from "@/lib/dashboard";
import { getPublicEnv } from "@/lib/env.public";
import { getSafeEnvSummary, getServerEnv } from "@/lib/env.server";
import { AccessControlError } from "@/server/adapters";
import { createWorkspaceRepository } from "@/server/repositories";
import type { WorkspaceSummary } from "@/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Workspace Overview",
  description: "Choose a ZeroForm AI planning workflow to inspect or start a draft.",
};

interface WorkspaceOverviewPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function WorkspaceOverviewPage({ searchParams }: WorkspaceOverviewPageProps) {
  const publicEnv = getPublicEnv();
  const safeRuntime = getSafeEnvSummary(getServerEnv());
  const params = await searchParams;
  const requestedState = typeof params.state === "string" ? params.state : undefined;

  let persistedWorkspaces: WorkspaceSummary[] = [];
  try {
    const repository = createWorkspaceRepository();
    persistedWorkspaces = await repository.list({
      isAuthenticated: false,
      isDemoMode: publicEnv.demoMode,
    });
  } catch (error) {
    if (!(error instanceof AccessControlError)) {
      throw error;
    }
    persistedWorkspaces = [];
  }

  const viewModel = buildDashboardViewModel(
    persistedWorkspaces,
    publicEnv.demoMode ? requestedState : undefined
  );

  return (
    <WorkspaceDashboard
      viewModel={viewModel}
      persistenceProvider={safeRuntime.persistenceProvider}
      aiProvider={safeRuntime.aiProvider}
      demoMode={publicEnv.demoMode}
    />
  );
}
