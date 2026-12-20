import type { Metadata } from "next";
import { CsvImportMapper } from "@/components/imports";
import { getPublicEnv } from "@/lib/env.public";
import { AccessControlError, EntityNotFoundError } from "@/server/adapters";
import { createServerServices, ServiceError } from "@/server/services";
import { WORKFLOW_KINDS, type WorkflowKind } from "@/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "CSV Import & Column Mapping",
  description:
    "Download workflow CSV templates, map unfamiliar column headers, and fix duplicates or invalid rows before importing.",
};

interface WorkspaceImportsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function WorkspaceImportsPage({ searchParams }: WorkspaceImportsPageProps) {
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
          requestId: "page-load-imports",
        },
        workspaceId
      );

      targetWorkspace = {
        id: record.workspace.id,
        title: record.workspace.title,
        workflowKind: record.workspace.workflowKind,
        currentVersion: record.workspace.currentVersion,
      };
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
    <CsvImportMapper
      initialWorkflow={targetWorkspace?.workflowKind ?? initialWorkflow}
      targetWorkspace={targetWorkspace}
      loadError={loadError}
    />
  );
}
