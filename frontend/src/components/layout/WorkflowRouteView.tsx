import { SharedWorkspaceLayout } from "@/components/workspace";
import type { WorkspaceInputMode } from "@/lib/workspace-creation";
import type { WorkspaceShellModel } from "@/lib/workspace-layout";
import type {
  ConstraintRule,
  GeneratedSchedule,
  InputDataset,
  PlanLifecycleState,
  ValidationReport,
  WorkflowModuleDescriptor,
} from "@/types";

export interface ActiveWorkspaceContext {
  id: string;
  title: string;
  description?: string;
  status: PlanLifecycleState;
  currentVersion: number;
  publishedVersion: number | null;
  updatedAtLabel: string;
  isSamplePreview: boolean;
  inputMode?: WorkspaceInputMode;
  inputDataset: InputDataset | null;
  constraints: readonly ConstraintRule[];
  schedule: GeneratedSchedule | null;
  validationReport: ValidationReport | null;
}

interface WorkflowRouteViewProps {
  workflow: WorkflowModuleDescriptor;
  activeWorkspace?: ActiveWorkspaceContext | null;
  loadError?: string;
}

export function WorkflowRouteView({
  workflow,
  activeWorkspace,
  loadError,
}: WorkflowRouteViewProps) {
  const model: WorkspaceShellModel = {
    workflow,
    workspace: activeWorkspace
      ? {
          id: activeWorkspace.id,
          title: activeWorkspace.title,
          description: activeWorkspace.description,
          status: activeWorkspace.status,
          currentVersion: activeWorkspace.currentVersion,
          publishedVersion: activeWorkspace.publishedVersion,
          updatedAtLabel: activeWorkspace.updatedAtLabel,
          isSamplePreview: activeWorkspace.isSamplePreview,
          inputMode: activeWorkspace.inputMode,
        }
      : null,
    inputDataset: activeWorkspace?.inputDataset ?? null,
    constraints: activeWorkspace?.constraints ?? [],
    schedule: activeWorkspace?.schedule ?? null,
    validationReport: activeWorkspace?.validationReport ?? null,
    loadError,
  };

  return <SharedWorkspaceLayout model={model} />;
}
