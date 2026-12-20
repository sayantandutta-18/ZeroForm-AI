import type { Metadata } from "next";
import { ManualEntryWorkspace } from "@/components/manual";
import { getPublicEnv } from "@/lib/env.public";
import { AccessControlError, EntityNotFoundError } from "@/server/adapters";
import { createServerServices, ServiceError } from "@/server/services";
import { WORKFLOW_KINDS, type WorkflowInputPayload, type WorkflowKind } from "@/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Manual Data Entry",
  description:
    "Structured workflow-specific add and edit forms to build validated inputs without file import or AI.",
};

interface WorkspaceManualPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function WorkspaceManualPage({ searchParams }: WorkspaceManualPageProps) {
  const params = await searchParams;
  const requestedWorkflow = typeof params.workflow === "string" ? params.workflow : undefined;
  const initialWorkflow: WorkflowKind =
    requestedWorkflow && (WORKFLOW_KINDS as readonly string[]).includes(requestedWorkflow)
      ? (requestedWorkflow as WorkflowKind)
      : "course-planner";

  const workspaceId = typeof params.workspaceId === "string" ? params.workspaceId : undefined;

  let targetWorkspace: {
    id: string;
    title: string;
    workflowKind: WorkflowKind;
    currentVersion: number;
  } | null = null;
  let initialPayload: WorkflowInputPayload | null = null;
  let loadError: string | undefined;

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
          requestId: "page-load-manual",
        },
        workspaceId
      );

      targetWorkspace = {
        id: record.workspace.id,
        title: record.workspace.title,
        workflowKind: record.workspace.workflowKind,
        currentVersion: record.workspace.currentVersion,
      };
      initialPayload = record.currentVersionSnapshot?.inputDataset?.payload ?? null;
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
  }

  return (
    <ManualEntryWorkspace
      initialWorkflow={targetWorkspace?.workflowKind ?? initialWorkflow}
      initialPayload={initialPayload}
      targetWorkspace={targetWorkspace}
      loadError={loadError}
    />
  );
}
