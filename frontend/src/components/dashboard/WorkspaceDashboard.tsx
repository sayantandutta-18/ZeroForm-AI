"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  DataTable,
  type TableColumn,
} from "@/components/ui";
import { WORKFLOW_MODULES } from "@/features";
import {
  filterDashboardItems,
  getDataStateMeta,
  getLifecycleBadgeVariant,
  type DashboardViewModel,
  type DashboardWorkspaceItem,
} from "@/lib/dashboard";
import type { WorkflowKind } from "@/types";

interface WorkspaceDashboardProps {
  viewModel: DashboardViewModel;
  persistenceProvider: string;
  aiProvider: string;
  demoMode: boolean;
}

export function WorkspaceDashboard({
  viewModel,
  persistenceProvider,
  aiProvider,
  demoMode,
}: WorkspaceDashboardProps) {
  const [workflowFilter, setWorkflowFilter] = useState<WorkflowKind | "all">("all");
  const filteredItems = filterDashboardItems(viewModel.items, workflowFilter);

  const columns: readonly TableColumn<DashboardWorkspaceItem>[] = [
    {
      key: "title",
      header: "Workspace",
      render: (row) => (
        <div>
          <Link
            href={row.href}
            className="font-semibold text-ink hover:text-accent hover:underline"
          >
            {row.title}
          </Link>
          <p className="text-xs text-ink-muted">{row.workflowTitle}</p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Lifecycle",
      render: (row) => <Badge variant={getLifecycleBadgeVariant(row.status)}>{row.status}</Badge>,
    },
    {
      key: "dataState",
      header: "Data State",
      render: (row) => {
        const meta = getDataStateMeta(row.dataState);
        return <Badge variant={meta.variant}>{meta.label}</Badge>;
      },
    },
    {
      key: "version",
      header: "Version",
      render: (row) => (
        <span className="font-mono text-xs text-ink-secondary">
          v{row.currentVersion}
          {row.publishedVersion ? ` (pub v${row.publishedVersion})` : ""}
        </span>
      ),
    },
    {
      key: "updated",
      header: "Updated",
      render: (row) => <span className="text-xs text-ink-muted">{row.updatedAtLabel}</span>,
    },
    {
      key: "action",
      header: "Action",
      render: (row) => (
        <Link
          href={row.href}
          className="inline-flex h-8 items-center justify-center rounded-md border border-border-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-muted"
        >
          Open
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header + Data Origin & Persistence Banner */}
      <section className="rounded-xl border border-border-subtle bg-surface p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                CP-14 Dashboard Overview
              </p>
              <Badge variant={viewModel.hasAnySaved ? "success" : "info"}>
                {viewModel.mode === "empty"
                  ? "Empty State"
                  : viewModel.hasAnySaved
                    ? "Saved Workspaces Active"
                    : "First-Time Sample Mode"}
              </Badge>
            </div>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              Operations Workspace Overview
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-secondary">
              Launch any of the four planning workflows or resume recent plans. Data badges clearly
              separate <strong className="text-ink">Saved</strong> repository records,{" "}
              <strong className="text-ink">Sample</strong> seeds, and{" "}
              <strong className="text-ink">Unsaved</strong> local drafts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Link
              href="/workspace/new"
              className="inline-flex h-9 items-center justify-center rounded-lg bg-accent px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-accent-hover"
            >
              + Create Workspace
            </Link>
            <span className="rounded-lg border border-border-subtle bg-surface-muted px-3 py-1.5 font-medium text-ink">
              Persistence: <span className="font-mono">{persistenceProvider}</span>
            </span>
            <span className="rounded-lg border border-border-subtle bg-surface-muted px-3 py-1.5 font-medium text-ink">
              AI: <span className="font-mono">{aiProvider}</span>
            </span>
          </div>
        </div>

        <div className="mt-5 grid gap-3 border-t border-border-subtle pt-4 sm:grid-cols-3">
          <div className="flex items-center justify-between rounded-lg border border-border-subtle bg-canvas px-3.5 py-2.5">
            <div>
              <p className="text-xs text-ink-muted">Saved Workspaces</p>
              <p className="text-lg font-bold text-ink">{viewModel.savedCount}</p>
            </div>
            <Badge variant="success">Saved</Badge>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-border-subtle bg-canvas px-3.5 py-2.5">
            <div>
              <p className="text-xs text-ink-muted">Sample Templates</p>
              <p className="text-lg font-bold text-ink">{viewModel.sampleCount}</p>
            </div>
            <Badge variant="info">Sample</Badge>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-border-subtle bg-canvas px-3.5 py-2.5">
            <div>
              <p className="text-xs text-ink-muted">Unsaved Drafts</p>
              <p className="text-lg font-bold text-ink">{viewModel.unsavedCount}</p>
            </div>
            <Badge variant="warning">Unsaved</Badge>
          </div>
        </div>

        {demoMode ? (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3 text-xs text-ink-muted">
            <span className="font-semibold text-ink-secondary">Preview Dashboard State:</span>
            <Link
              href="/workspace"
              className={`rounded-md border px-2.5 py-1 font-medium ${
                viewModel.mode === "first-time"
                  ? "border-accent bg-accent-soft text-accent"
                  : "border-border-subtle bg-surface-muted text-ink hover:bg-slate-200"
              }`}
            >
              First-Time
            </Link>
            <Link
              href="/workspace?state=populated"
              className={`rounded-md border px-2.5 py-1 font-medium ${
                viewModel.mode === "populated"
                  ? "border-accent bg-accent-soft text-accent"
                  : "border-border-subtle bg-surface-muted text-ink hover:bg-slate-200"
              }`}
            >
              Populated (Saved + Sample + Unsaved)
            </Link>
            <Link
              href="/workspace?state=empty"
              className={`rounded-md border px-2.5 py-1 font-medium ${
                viewModel.mode === "empty"
                  ? "border-accent bg-accent-soft text-accent"
                  : "border-border-subtle bg-surface-muted text-ink hover:bg-slate-200"
              }`}
            >
              Empty State
            </Link>
          </div>
        ) : null}
      </section>

      {/* Quick Actions & Four Workflow Cards */}
      <section aria-labelledby="quick-workflows-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="quick-workflows-heading" className="text-base font-semibold text-ink">
            Quick Actions &amp; Core Workflows
          </h2>
          <span className="text-xs text-ink-muted">All 4 academic operations modules</span>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {WORKFLOW_MODULES.map((workflow) => {
            const matchingCount = viewModel.items.filter(
              (item) => item.workflowKind === workflow.id
            ).length;
            return (
              <Card key={workflow.id} className="flex flex-col justify-between">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle>{workflow.title}</CardTitle>
                    <Badge variant={matchingCount > 0 ? "accent" : "neutral"}>
                      {matchingCount > 0 ? `${matchingCount} Active` : "Ready"}
                    </Badge>
                  </div>
                  <CardDescription>{workflow.summary}</CardDescription>
                </CardHeader>
                <CardContent>
                  <dl className="space-y-1.5 text-xs">
                    <div>
                      <dt className="inline font-semibold text-ink">Inputs: </dt>
                      <dd className="inline text-ink-secondary">{workflow.inputsSummary}</dd>
                    </div>
                    <div>
                      <dt className="inline font-semibold text-ink">Outputs: </dt>
                      <dd className="inline text-ink-secondary">{workflow.outputsSummary}</dd>
                    </div>
                  </dl>
                </CardContent>
                <CardFooter className="justify-between">
                  <button
                    type="button"
                    onClick={() => setWorkflowFilter(workflow.id)}
                    className="text-xs font-medium text-ink-secondary hover:text-accent hover:underline"
                  >
                    Filter table by {workflow.shortTitle}
                  </button>
                  <Link
                    href={`/workspace/new?workflow=${workflow.id}`}
                    className="inline-flex h-9 items-center justify-center rounded-lg bg-accent px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-accent-hover"
                  >
                    Create {workflow.shortTitle}
                  </Link>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Recent Workspaces / Empty State */}
      <section aria-labelledby="recent-workspaces-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="recent-workspaces-heading" className="text-base font-semibold text-ink">
              Recent Workspaces
            </h2>
            <p className="text-xs text-ink-secondary">
              {viewModel.hasAnySaved
                ? "Showing saved repository workspaces and active drafts."
                : "No saved workspaces yet — preview a sample workspace or start a fresh draft."}
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter workspaces">
            <button
              type="button"
              onClick={() => setWorkflowFilter("all")}
              className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                workflowFilter === "all"
                  ? "bg-accent text-white"
                  : "border border-border-subtle bg-surface text-ink-secondary hover:bg-surface-muted"
              }`}
            >
              All ({viewModel.items.length})
            </button>
            {WORKFLOW_MODULES.map((wf) => (
              <button
                key={wf.id}
                type="button"
                onClick={() => setWorkflowFilter(wf.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  workflowFilter === wf.id
                    ? "bg-accent text-white"
                    : "border border-border-subtle bg-surface text-ink-secondary hover:bg-surface-muted"
                }`}
              >
                {wf.shortTitle}
              </button>
            ))}
          </div>
        </div>

        {filteredItems.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center">
              <Badge variant="warning">Empty Workspace List</Badge>
              <h3 className="mt-3 text-lg font-semibold text-ink">
                {workflowFilter === "all"
                  ? "No workspaces created or loaded yet"
                  : "No workspaces match the selected workflow filter"}
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-secondary">
                {workflowFilter === "all"
                  ? "Start a workflow from the cards above or switch to Sample Mode to inspect synthetic planning data."
                  : "Clear the workflow filter or open the workflow directly to create a new draft."}
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                {workflowFilter !== "all" ? (
                  <button
                    type="button"
                    onClick={() => setWorkflowFilter("all")}
                    className="inline-flex h-10 items-center justify-center rounded-lg border border-border-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-surface-muted"
                  >
                    Show All Workspaces
                  </button>
                ) : null}
                <Link
                  href="/workspace/new"
                  className="inline-flex h-10 items-center justify-center rounded-lg bg-accent px-4 text-sm font-semibold text-white hover:bg-accent-hover"
                >
                  Create Workspace
                </Link>
              </div>
            </CardContent>
          </Card>
        ) : (
          <DataTable
            caption="Recent ZeroForm AI workspaces and sample templates"
            columns={columns}
            rows={filteredItems}
            getRowKey={(row) => row.id}
          />
        )}
      </section>
    </div>
  );
}
