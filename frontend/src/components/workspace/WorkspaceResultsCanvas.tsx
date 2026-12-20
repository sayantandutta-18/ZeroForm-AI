"use client";

import Link from "next/link";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  type TableColumn,
} from "@/components/ui";
import type { ResultsCanvasSummary, WorkspaceRecordPreviewRow } from "@/lib/workspace-layout";
import type { WorkflowModuleDescriptor } from "@/types";

interface WorkspaceResultsCanvasProps {
  workflow: WorkflowModuleDescriptor;
  summary: ResultsCanvasSummary;
}

const OUTPUT_COLUMNS: readonly TableColumn<WorkspaceRecordPreviewRow>[] = [
  {
    key: "primary",
    header: "Allocation",
    render: (row) => <span className="font-medium text-ink">{row.primary}</span>,
  },
  {
    key: "secondary",
    header: "Assignment Details",
    render: (row) => <span className="text-xs text-ink-secondary">{row.secondary}</span>,
  },
  {
    key: "badge",
    header: "State",
    render: (row) => <Badge variant="success">{row.badge}</Badge>,
  },
];

function getCanvasBadge(state: ResultsCanvasSummary["state"]): {
  label: string;
  variant: "success" | "info" | "warning" | "neutral";
} {
  if (state === "generated") {
    return { label: "Generated", variant: "success" };
  }
  if (state === "attention") {
    return { label: "Needs Review", variant: "warning" };
  }
  if (state === "ready") {
    return { label: "Ready to Solve", variant: "info" };
  }
  return { label: "Awaiting Inputs", variant: "neutral" };
}

export function WorkspaceResultsCanvas({ workflow, summary }: WorkspaceResultsCanvasProps) {
  const statusBadge = getCanvasBadge(summary.state);

  return (
    <Card aria-label="Workspace results canvas">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Results Canvas
            </p>
            <CardTitle className="mt-1">{summary.headline}</CardTitle>
          </div>
          <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
        </div>
        <CardDescription>{summary.description}</CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <dl className="grid gap-3 sm:grid-cols-3">
          {summary.metrics.map((metric) => (
            <div
              key={metric.label}
              className="rounded-lg border border-border-subtle bg-surface-muted px-3.5 py-2.5"
            >
              <dt className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                {metric.label}
              </dt>
              <dd className="mt-1 text-sm font-medium text-ink">{metric.value}</dd>
            </div>
          ))}
        </dl>

        {summary.rows.length > 0 ? (
          <div className="space-y-2">
            <DataTable
              caption={`${workflow.title} generated allocation canvas`}
              columns={OUTPUT_COLUMNS}
              rows={summary.rows}
              getRowKey={(row) => row.id}
            />
            {summary.totalRowCount > summary.rows.length ? (
              <p className="text-xs text-ink-muted">
                Showing {summary.rows.length} of {summary.totalRowCount} generated allocations.
              </p>
            ) : null}
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-border-strong bg-canvas p-5">
            <h3 className="text-sm font-semibold text-ink">
              {workflow.shortTitle} Allocation Workspace Canvas
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
              {summary.state === "ready"
                ? `Inputs and constraints are present in the workbench. Deterministic ${workflow.shortTitle} generation and interactive cell locking will render results directly into this canvas.`
                : `Once ${workflow.shortTitle} data is loaded, generated placements, conflict highlights, and exportable views (${workflow.outputsSummary}) appear here.`}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {summary.state === "empty" ? (
                <Link
                  href={`${workflow.href}?sample=1`}
                  className="inline-flex h-9 items-center justify-center rounded-lg bg-accent px-3.5 text-xs font-semibold text-white hover:bg-accent-hover"
                >
                  Open Synthetic Sample
                </Link>
              ) : null}
              <Link
                href={`/workspace/new?workflow=${workflow.id}`}
                className="inline-flex h-9 items-center justify-center rounded-lg border border-border-strong bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-surface-muted"
              >
                Start Guided Draft
              </Link>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
