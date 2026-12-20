import Link from "next/link";
import { Badge } from "@/components/ui";
import { WORKFLOW_MODULES } from "@/features";
import { isWorkspaceInputMode, type WorkspaceInputMode } from "@/lib/workspace-creation";
import type { PlanLifecycleState, WorkflowModuleDescriptor } from "@/types";

export interface ActiveWorkspaceContext {
  id: string;
  title: string;
  description?: string;
  status: PlanLifecycleState;
  currentVersion: number;
  hasSeedPayload: boolean;
  inputMode?: WorkspaceInputMode;
}

interface WorkflowRouteViewProps {
  workflow: WorkflowModuleDescriptor;
  activeWorkspace?: ActiveWorkspaceContext | null;
}

function getNextStepGuidance(
  inputMode: WorkspaceInputMode | undefined,
  hasSeedPayload: boolean
): { badge: string; message: string } {
  if (inputMode === "sample" || hasSeedPayload) {
    return {
      badge: "Sample Dataset Loaded",
      message:
        "Synthetic seed dataset and starter constraints are loaded. Next step: inspect records and run validation/generation.",
    };
  }
  if (inputMode === "import") {
    return {
      badge: "Ready for CSV / Document Import",
      message:
        "Blank draft initialized for file import. Next step: upload a CSV or document and review mapped columns.",
    };
  }
  if (inputMode === "manual") {
    return {
      badge: "Ready for Manual Entry",
      message:
        "Blank draft initialized. Next step: enter courses, students, rooms, or faculty availability directly.",
    };
  }
  return {
    badge: "Workflow Overview",
    message:
      "Start a new saved draft via the guided creation wizard or switch between workflows below.",
  };
}

export function WorkflowRouteView({ workflow, activeWorkspace }: WorkflowRouteViewProps) {
  const otherWorkflows = WORKFLOW_MODULES.filter((item) => item.id !== workflow.id);
  const normalizedMode = isWorkspaceInputMode(activeWorkspace?.inputMode)
    ? activeWorkspace?.inputMode
    : undefined;
  const nextStep = getNextStepGuidance(normalizedMode, Boolean(activeWorkspace?.hasSeedPayload));

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-border-subtle bg-surface p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-accent">
                {activeWorkspace ? "Active Workspace Draft" : "Workflow Entry"}
              </span>
              <Badge variant="info">{activeWorkspace?.status ?? "DRAFT"}</Badge>
              {activeWorkspace ? (
                <Badge variant="success">Saved v{activeWorkspace.currentVersion}</Badge>
              ) : null}
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {activeWorkspace ? activeWorkspace.title : workflow.title}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-secondary">
              {activeWorkspace?.description ?? workflow.summary}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              href={`/workspace/new?workflow=${workflow.id}`}
              className="inline-flex h-10 items-center justify-center rounded-lg bg-accent px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-accent-hover"
            >
              + New {workflow.shortTitle}
            </Link>
            <Link
              href="/workspace"
              className="inline-flex h-10 items-center justify-center rounded-lg border border-border-strong bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted"
            >
              Back to Workspace
            </Link>
          </div>
        </div>

        <div className="mt-5 rounded-lg border border-border-subtle bg-accent-soft/40 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="accent">{nextStep.badge}</Badge>
            {activeWorkspace ? (
              <span className="font-mono text-xs text-ink-muted">ID: {activeWorkspace.id}</span>
            ) : null}
          </div>
          <p className="mt-1.5 text-sm text-ink">{nextStep.message}</p>
        </div>

        <div className="mt-5 grid gap-4 border-t border-border-subtle pt-5 sm:grid-cols-2">
          <div className="rounded-lg border border-border-subtle bg-surface-muted p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Supported Inputs (Phase 05)
            </h2>
            <p className="mt-1.5 text-sm text-ink">{workflow.inputsSummary}</p>
          </div>
          <div className="rounded-lg border border-border-subtle bg-surface-muted p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Deterministic Outputs (Phase 06–07)
            </h2>
            <p className="mt-1.5 text-sm text-ink">{workflow.outputsSummary}</p>
          </div>
        </div>
      </section>

      <section
        aria-labelledby="switch-workflow-heading"
        className="rounded-xl border border-border-subtle bg-surface p-5 shadow-sm"
      >
        <h2 id="switch-workflow-heading" className="text-sm font-semibold text-ink">
          Switch Workflow
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {otherWorkflows.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              className="rounded-lg border border-border-subtle bg-canvas p-3.5 transition-colors hover:border-accent hover:bg-accent-soft"
            >
              <p className="text-sm font-semibold text-ink">{item.title}</p>
              <p className="mt-1 font-mono text-xs text-ink-muted">{item.href}</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
