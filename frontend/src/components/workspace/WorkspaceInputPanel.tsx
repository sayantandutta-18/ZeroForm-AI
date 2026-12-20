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
  Tabs,
  type TableColumn,
} from "@/components/ui";
import type { WorkflowInputSummary, WorkspaceRecordPreviewRow } from "@/lib/workspace-layout";
import type { WorkflowModuleDescriptor } from "@/types";

interface WorkspaceInputPanelProps {
  workflow: WorkflowModuleDescriptor;
  summary: WorkflowInputSummary;
}

const PREVIEW_COLUMNS: readonly TableColumn<WorkspaceRecordPreviewRow>[] = [
  {
    key: "primary",
    header: "Record",
    render: (row) => <span className="font-medium text-ink">{row.primary}</span>,
  },
  {
    key: "secondary",
    header: "Details",
    render: (row) => <span className="text-xs text-ink-secondary">{row.secondary}</span>,
  },
  {
    key: "badge",
    header: "Type",
    render: (row) => <Badge variant="neutral">{row.badge}</Badge>,
  },
];

export function WorkspaceInputPanel({ workflow, summary }: WorkspaceInputPanelProps) {
  const overviewContent = (
    <div className="space-y-4">
      <dl className="grid gap-3 sm:grid-cols-1">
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

      <div className="rounded-lg border border-border-subtle bg-canvas p-3.5">
        <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
          Domain Schema Fields
        </p>
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {summary.expectedColumns.map((column) => (
            <li
              key={column}
              className="rounded-md border border-border-subtle bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary"
            >
              {column}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );

  const recordsContent = summary.hasData ? (
    <div className="space-y-3">
      <DataTable
        caption={`${workflow.title} input records preview`}
        columns={PREVIEW_COLUMNS}
        rows={summary.rows}
        getRowKey={(row) => row.id}
        emptyMessage="No input rows loaded."
      />
      {summary.totalRowCount > summary.rows.length ? (
        <p className="text-xs text-ink-muted">
          Showing {summary.rows.length} of {summary.totalRowCount} loaded records.
        </p>
      ) : null}
    </div>
  ) : (
    <div className="rounded-lg border border-dashed border-border-strong bg-surface-muted/60 p-4 text-sm">
      <p className="font-semibold text-ink">No {workflow.shortTitle} Records Loaded Yet</p>
      <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
        Supported inputs: {workflow.inputsSummary}. Load the synthetic sample dataset or start a
        guided draft to populate this panel.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link
          href={`${workflow.href}?sample=1`}
          className="inline-flex h-8 items-center justify-center rounded-lg bg-accent px-3 text-xs font-semibold text-white hover:bg-accent-hover"
        >
          Load Sample Preview
        </Link>
        <Link
          href={`/workspace/new?workflow=${workflow.id}`}
          className="inline-flex h-8 items-center justify-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-muted"
        >
          Create Saved Draft
        </Link>
      </div>
    </div>
  );

  return (
    <Card aria-label="Workspace input panel">
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Input Panel
            </p>
            <CardTitle className="mt-1">{summary.entityHeading}</CardTitle>
          </div>
          <Badge variant={summary.hasData ? "success" : "warning"}>
            {summary.hasData ? `${summary.totalRowCount} Records` : "Empty"}
          </Badge>
        </div>
        <CardDescription>{workflow.inputsSummary}</CardDescription>
      </CardHeader>
      <CardContent>
        <Tabs
          ariaLabel={`${workflow.shortTitle} input views`}
          defaultTabId={summary.hasData ? "overview" : "records"}
          items={[
            { id: "overview", label: "Summary", content: overviewContent },
            {
              id: "records",
              label: `Records (${summary.totalRowCount})`,
              content: recordsContent,
            },
          ]}
        />
      </CardContent>
    </Card>
  );
}
