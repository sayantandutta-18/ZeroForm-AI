import { getWorkflowModule } from "../features/index.ts";
import type { WorkflowKind } from "../types/index.ts";

export type WorkspaceInputMode = "sample" | "import" | "manual";

export interface InputModeOption {
  id: WorkspaceInputMode;
  title: string;
  description: string;
  badge: string;
  loadDemoSeed: boolean;
}

export const WORKSPACE_INPUT_MODES: readonly InputModeOption[] = [
  {
    id: "sample",
    title: "Load Synthetic Sample Dataset",
    description:
      "Bootstrap the workspace with verified synthetic records and starter constraints so you can test generation immediately.",
    badge: "Recommended",
    loadDemoSeed: true,
  },
  {
    id: "import",
    title: "Import CSV or Document",
    description: "Start an empty draft prepared for CSV mapping or PDF/image extraction review.",
    badge: "Upload",
    loadDemoSeed: false,
  },
  {
    id: "manual",
    title: "Manual Structured Entry",
    description:
      "Create a clean workspace and add courses, students, rooms, or faculty records manually.",
    badge: "Blank Draft",
    loadDemoSeed: false,
  },
] as const;

export function isWorkspaceInputMode(value: string | undefined): value is WorkspaceInputMode {
  return value === "sample" || value === "import" || value === "manual";
}

export function buildWorkspaceCreationRedirectHref(
  workflowKind: WorkflowKind,
  workspaceId: string,
  inputMode: WorkspaceInputMode
): string {
  const workflow = getWorkflowModule(workflowKind);
  const params = new URLSearchParams({
    workspaceId,
    inputMode,
  });
  return `${workflow.href}?${params.toString()}`;
}
