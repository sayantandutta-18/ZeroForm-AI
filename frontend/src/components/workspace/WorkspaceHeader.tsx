import Link from "next/link";
import { Badge, FormSummaryAlert } from "@/components/ui";
import { getLifecycleBadgeVariant } from "@/lib/dashboard";
import { isWorkspaceInputMode, type WorkspaceInputMode } from "@/lib/workspace-creation";
import type { WorkspaceHeaderSnapshot } from "@/lib/workspace-layout";
import type { WorkflowModuleDescriptor } from "@/types";

interface WorkspaceHeaderProps {
  workflow: WorkflowModuleDescriptor;
  workspace: WorkspaceHeaderSnapshot | null;
  hasInputs: boolean;
  loadError?: string;
}

function getInputModeBadge(
  inputMode: WorkspaceInputMode | undefined,
  isSamplePreview: boolean,
  hasInputs: boolean
): { label: string; variant: "accent" | "info" | "neutral" | "success" } {
  if (isSamplePreview) {
    return { label: "Sample Preview", variant: "info" };
  }
  if (inputMode === "sample" || hasInputs) {
    return { label: "Sample Dataset Loaded", variant: "accent" };
  }
  if (inputMode === "import") {
    return { label: "Ready for Import", variant: "info" };
  }
  if (inputMode === "manual") {
    return { label: "Manual Draft", variant: "neutral" };
  }
  return { label: "Workflow Overview", variant: "neutral" };
}

export function WorkspaceHeader({
  workflow,
  workspace,
  hasInputs,
  loadError,
}: WorkspaceHeaderProps) {
  const normalizedMode = isWorkspaceInputMode(workspace?.inputMode)
    ? workspace?.inputMode
    : undefined;
  const originBadge = getInputModeBadge(
    normalizedMode,
    Boolean(workspace?.isSamplePreview),
    hasInputs
  );
  const status = workspace?.status ?? "DRAFT";

  return (
    <header
      aria-labelledby="workspace-header-title"
      className="rounded-xl border border-border-subtle bg-surface p-5 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-accent">
              {workflow.shortTitle} Workspace
            </span>
            <Badge variant={getLifecycleBadgeVariant(status)}>{status}</Badge>
            {workspace ? (
              workspace.isSamplePreview ? (
                <Badge variant="info">Preview Template v{workspace.currentVersion}</Badge>
              ) : (
                <Badge variant="success">Saved v{workspace.currentVersion}</Badge>
              )
            ) : null}
            <Badge variant={originBadge.variant}>{originBadge.label}</Badge>
          </div>

          <h1
            id="workspace-header-title"
            className="mt-2 break-words text-2xl font-bold tracking-tight text-ink sm:text-3xl"
          >
            {workspace ? workspace.title : workflow.title}
          </h1>

          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-secondary">
            {workspace?.description ?? workflow.summary}
          </p>

          <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 border-t border-border-subtle pt-3 text-xs text-ink-muted">
            <div>
              <dt className="inline font-semibold text-ink-secondary">Module: </dt>
              <dd className="inline font-mono">{workflow.id}</dd>
            </div>
            {workspace ? (
              <>
                <div>
                  <dt className="inline font-semibold text-ink-secondary">Workspace ID: </dt>
                  <dd className="inline font-mono">{workspace.id}</dd>
                </div>
                <div>
                  <dt className="inline font-semibold text-ink-secondary">Updated: </dt>
                  <dd className="inline">{workspace.updatedAtLabel}</dd>
                </div>
              </>
            ) : (
              <div>
                <dt className="inline font-semibold text-ink-secondary">Mode: </dt>
                <dd className="inline">No active persisted draft selected</dd>
              </div>
            )}
          </dl>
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
            All Workspaces
          </Link>
        </div>
      </div>

      {loadError ? (
        <div className="mt-4">
          <FormSummaryAlert formError={loadError} />
        </div>
      ) : null}
    </header>
  );
}
