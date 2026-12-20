"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge, Button } from "@/components/ui";
import type { WorkspacePanelFilter } from "@/lib/workspace-layout";
import type { WorkflowModuleDescriptor } from "@/types";

interface WorkspaceActionToolbarProps {
  workflow: WorkflowModuleDescriptor;
  workspaceId?: string;
  hasWorkspace: boolean;
  isSamplePreview: boolean;
  hasInputs: boolean;
  hasSchedule: boolean;
  confirmedRuleCount: number;
  activeFilter: WorkspacePanelFilter;
  onFilterChange: (filter: WorkspacePanelFilter) => void;
}

const FILTER_OPTIONS: ReadonlyArray<{ id: WorkspacePanelFilter; label: string }> = [
  { id: "all", label: "All Panels" },
  { id: "inputs", label: "Inputs" },
  { id: "constraints", label: "Constraints" },
  { id: "results", label: "Results" },
  { id: "validation", label: "Validation" },
];

export function WorkspaceActionToolbar({
  workflow,
  workspaceId,
  hasWorkspace,
  isSamplePreview,
  hasInputs,
  hasSchedule,
  confirmedRuleCount,
  activeFilter,
  onFilterChange,
}: WorkspaceActionToolbarProps) {
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  function focusPanelWithNotice(filter: WorkspacePanelFilter, message: string) {
    onFilterChange(filter);
    setStatusMessage(message);
  }

  return (
    <section
      aria-label="Workspace action toolbar"
      className="rounded-xl border border-border-subtle bg-surface p-3.5 shadow-sm sm:px-5"
    >
      <div
        role="toolbar"
        aria-label={`${workflow.shortTitle} workspace controls`}
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Panel view filters">
          {FILTER_OPTIONS.map((option) => {
            const active = activeFilter === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                onClick={() => onFilterChange(option.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-accent text-white shadow-sm"
                    : "border border-border-subtle bg-surface-muted text-ink-secondary hover:bg-surface hover:text-ink"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={
              workspaceId
                ? `/workspace/imports?workflow=${workflow.id}&workspaceId=${encodeURIComponent(workspaceId)}`
                : `/workspace/imports?workflow=${workflow.id}`
            }
            className="inline-flex h-8 items-center justify-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted"
          >
            Import CSV
          </Link>
          <Link
            href={
              workspaceId
                ? `/workspace/manual?workflow=${workflow.id}&workspaceId=${encodeURIComponent(workspaceId)}`
                : `/workspace/manual?workflow=${workflow.id}`
            }
            className="inline-flex h-8 items-center justify-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted"
          >
            Manual Entry
          </Link>

          {!hasInputs && !isSamplePreview ? (
            <Link
              href={`${workflow.href}?sample=1`}
              className="inline-flex h-8 items-center justify-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted"
            >
              Load Sample Data
            </Link>
          ) : null}

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() =>
              focusPanelWithNotice(
                "inputs",
                hasInputs
                  ? `Focused Input Panel for ${workflow.shortTitle}. File import and cell editing connect in Phase 05.`
                  : `Input Panel focused. Create a workspace or load the synthetic sample to inspect ${workflow.shortTitle} inputs.`
              )
            }
          >
            Inspect Inputs
          </Button>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!hasInputs}
            onClick={() =>
              focusPanelWithNotice(
                "validation",
                confirmedRuleCount > 0
                  ? `Validation Summary focused (${confirmedRuleCount} confirmed rules ready for solver validation).`
                  : "Validation Summary focused. Confirm starter constraints before running validation."
              )
            }
          >
            Check Readiness
          </Button>

          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={!hasInputs}
            onClick={() =>
              focusPanelWithNotice(
                "results",
                hasSchedule
                  ? `Results Canvas focused showing generated ${workflow.shortTitle} output.`
                  : `Results Canvas focused. ${hasWorkspace ? "Draft" : "Preview"} inputs are loaded; interactive solve triggers wire in Phase 06.`
              )
            }
          >
            Results Canvas
          </Button>

          <Badge variant={hasSchedule ? "success" : "neutral"}>
            {hasSchedule ? "Export Ready" : "Pre-Export"}
          </Badge>
        </div>
      </div>

      {statusMessage ? (
        <p
          role="status"
          aria-live="polite"
          className="mt-2.5 rounded-lg border border-border-subtle bg-surface-muted px-3 py-2 text-xs text-ink-secondary"
        >
          {statusMessage}
        </p>
      ) : null}
    </section>
  );
}
