import Link from "next/link";
import { WORKFLOW_MODULES } from "@/features";
import type { WorkflowModuleDescriptor } from "@/types";

interface WorkflowRouteViewProps {
  workflow: WorkflowModuleDescriptor;
}

export function WorkflowRouteView({ workflow }: WorkflowRouteViewProps) {
  const otherWorkflows = WORKFLOW_MODULES.filter((item) => item.id !== workflow.id);

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-border-subtle bg-surface p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-accent">
                Workflow Entry
              </span>
              <span className="rounded-full border border-[var(--zf-info-border)] bg-info-bg px-2.5 py-0.5 font-mono text-xs font-medium text-info">
                DRAFT
              </span>
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {workflow.title}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-secondary">
              {workflow.summary}
            </p>
          </div>

          <Link
            href="/workspace"
            className="inline-flex shrink-0 items-center justify-center rounded-lg border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted"
          >
            Back to Workspace
          </Link>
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
