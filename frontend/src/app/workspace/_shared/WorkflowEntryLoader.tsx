import {
  WorkflowRouteView,
  type ActiveWorkspaceContext,
} from "@/components/layout/WorkflowRouteView";
import { getWorkflowModule } from "@/features";
import { getPublicEnv } from "@/lib/env.public";
import { isWorkspaceInputMode } from "@/lib/workspace-creation";
import { AccessControlError, EntityNotFoundError } from "@/server/adapters";
import { getWorkflowSeedPreset } from "@/server/seeds";
import { createServerServices, ServiceError } from "@/server/services";
import type { InputDataset, WorkflowKind, WorkspaceVersion } from "@/types";

interface WorkflowEntryLoaderProps {
  workflowId: WorkflowKind;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function WorkflowEntryLoader({ workflowId, searchParams }: WorkflowEntryLoaderProps) {
  const workflow = getWorkflowModule(workflowId);
  const params = await searchParams;
  const workspaceId = typeof params.workspaceId === "string" ? params.workspaceId : undefined;
  const sampleFlag = typeof params.sample === "string" ? params.sample : undefined;
  const rawInputMode = typeof params.inputMode === "string" ? params.inputMode : undefined;
  const inputMode = isWorkspaceInputMode(rawInputMode) ? rawInputMode : undefined;

  let activeWorkspace: ActiveWorkspaceContext | null = null;
  let versionHistory: WorkspaceVersion[] = [];
  let loadError: string | undefined;

  if (workspaceId) {
    try {
      const publicEnv = getPublicEnv();
      const services = createServerServices();
      const ctx = {
        principal: {
          isAuthenticated: false,
          isDemoMode: publicEnv.demoMode,
        },
        requestId: `page-load-${workflowId}`,
      };
      const record = await services.workspaces.getWorkspace(ctx, workspaceId);

      if (record.workspace.workflowKind === workflowId) {
        const snapshot = record.currentVersionSnapshot;
        versionHistory = await services.workspaces.listVersions(ctx, workspaceId);
        activeWorkspace = {
          id: record.workspace.id,
          title: record.workspace.title,
          description: record.workspace.description,
          status: record.workspace.status,
          currentVersion: record.workspace.currentVersion,
          publishedVersion: record.workspace.publishedVersion,
          updatedAtLabel: record.workspace.updatedAt.slice(0, 10),
          isSamplePreview: false,
          inputMode,
          inputDataset: snapshot?.inputDataset ?? null,
          constraints: snapshot?.constraints ?? [],
          schedule: snapshot?.schedule ?? null,
          validationReport: snapshot?.validationReport ?? null,
          versionHistory,
        };
      } else {
        loadError = `Workspace "${record.workspace.title}" belongs to "${record.workspace.workflowKind}", not "${workflowId}".`;
      }
    } catch (error) {
      if (
        error instanceof EntityNotFoundError ||
        error instanceof AccessControlError ||
        error instanceof ServiceError
      ) {
        loadError = error.message;
      } else {
        throw error;
      }
    }
  } else if (sampleFlag === "1") {
    const preset = getWorkflowSeedPreset(workflowId, "standard");
    const previewDataset: InputDataset = {
      id: `00000000-0000-4000-8000-000000000101`,
      workspaceId: `00000000-0000-4000-8000-000000000100`,
      versionNumber: 1,
      workflowKind: workflowId,
      payload: preset.inputPayload,
      sourceBatchIds: [],
      normalizationWarnings: [],
      updatedAt: "2026-12-20T00:00:00.000Z",
    };

    activeWorkspace = {
      id: "sample-preview",
      title: preset.title,
      description: preset.description,
      status: "DRAFT",
      currentVersion: 1,
      publishedVersion: null,
      updatedAtLabel: "Synthetic seed",
      isSamplePreview: true,
      inputMode: "sample",
      inputDataset: previewDataset,
      constraints: preset.constraints,
      schedule: null,
      validationReport: null,
    };
  }

  return (
    <WorkflowRouteView
      workflow={workflow}
      activeWorkspace={activeWorkspace}
      loadError={loadError}
    />
  );
}
