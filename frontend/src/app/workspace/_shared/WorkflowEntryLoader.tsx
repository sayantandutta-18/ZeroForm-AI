import {
  WorkflowRouteView,
  type ActiveWorkspaceContext,
} from "@/components/layout/WorkflowRouteView";
import { getWorkflowModule } from "@/features";
import { getPublicEnv } from "@/lib/env.public";
import { isWorkspaceInputMode } from "@/lib/workspace-creation";
import { AccessControlError, EntityNotFoundError } from "@/server/adapters";
import { createServerServices } from "@/server/services";
import type { WorkflowKind } from "@/types";

interface WorkflowEntryLoaderProps {
  workflowId: WorkflowKind;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function WorkflowEntryLoader({ workflowId, searchParams }: WorkflowEntryLoaderProps) {
  const workflow = getWorkflowModule(workflowId);
  const params = await searchParams;
  const workspaceId = typeof params.workspaceId === "string" ? params.workspaceId : undefined;
  const rawInputMode = typeof params.inputMode === "string" ? params.inputMode : undefined;
  const inputMode = isWorkspaceInputMode(rawInputMode) ? rawInputMode : undefined;

  let activeWorkspace: ActiveWorkspaceContext | null = null;
  if (workspaceId) {
    try {
      const publicEnv = getPublicEnv();
      const services = createServerServices();
      const record = await services.workspaces.getWorkspace(
        {
          principal: {
            isAuthenticated: false,
            isDemoMode: publicEnv.demoMode,
          },
          requestId: `page-load-${workflowId}`,
        },
        workspaceId
      );

      if (record.workspace.workflowKind === workflowId) {
        activeWorkspace = {
          id: record.workspace.id,
          title: record.workspace.title,
          description: record.workspace.description,
          status: record.workspace.status,
          currentVersion: record.workspace.currentVersion,
          hasSeedPayload: Boolean(record.currentVersionSnapshot?.inputDataset),
          inputMode,
        };
      }
    } catch (error) {
      if (!(error instanceof EntityNotFoundError || error instanceof AccessControlError)) {
        throw error;
      }
      activeWorkspace = null;
    }
  }

  return <WorkflowRouteView workflow={workflow} activeWorkspace={activeWorkspace} />;
}
