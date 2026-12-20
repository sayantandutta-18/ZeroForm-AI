import type { Metadata } from "next";
import { WorkspaceCreationWizard } from "@/components/dashboard/WorkspaceCreationWizard";
import { WORKFLOW_KINDS, type WorkflowKind } from "@/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create Workspace",
  description:
    "Guided flow to choose a ZeroForm AI workflow, name your draft, and pick an input method.",
};

interface NewWorkspacePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function NewWorkspacePage({ searchParams }: NewWorkspacePageProps) {
  const params = await searchParams;
  const requested = typeof params.workflow === "string" ? params.workflow : undefined;
  const initialWorkflow: WorkflowKind =
    requested && (WORKFLOW_KINDS as readonly string[]).includes(requested)
      ? (requested as WorkflowKind)
      : "course-planner";

  return <WorkspaceCreationWizard initialWorkflow={initialWorkflow} />;
}
