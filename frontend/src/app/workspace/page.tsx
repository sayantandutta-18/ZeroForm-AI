import type { Metadata } from "next";
import Link from "next/link";
import { WORKFLOW_MODULES } from "@/features";
import { getSafeEnvSummary, getServerEnv } from "@/lib/env.server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Workspace Overview",
  description: "Choose a ZeroForm AI planning workflow to inspect or start a draft.",
};

export default function WorkspaceOverviewPage() {
  const safeRuntime = getSafeEnvSummary(getServerEnv());

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-border-subtle bg-surface p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-accent">
              Workspace Entry
            </p>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              Operations Workspace Overview
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-secondary">
              Select one of the four academic planning workflows below. Private workspace routes are
              marked <code className="font-mono text-xs text-ink">noindex, nofollow</code>.
            </p>
          </div>
          <span className="rounded-full border border-[var(--zf-success-border)] bg-success-bg px-3 py-1 text-xs font-semibold text-success">
            Persistence: {safeRuntime.persistenceProvider}
          </span>
        </div>
      </section>

      <section aria-labelledby="workspace-launchers-heading" className="grid gap-4 md:grid-cols-2">
        <h2 id="workspace-launchers-heading" className="sr-only">
          Workflow Launchers
        </h2>
        {WORKFLOW_MODULES.map((workflow) => (
          <article
            key={workflow.id}
            className="flex flex-col justify-between rounded-xl border border-border-subtle bg-surface p-5 shadow-sm"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-semibold text-ink">{workflow.title}</h3>
                <span className="rounded-full bg-surface-muted px-2.5 py-0.5 font-mono text-xs text-ink-muted">
                  DRAFT
                </span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{workflow.summary}</p>
              <dl className="mt-4 space-y-1.5 border-t border-border-subtle pt-3 text-xs">
                <div>
                  <dt className="inline font-semibold text-ink">Inputs: </dt>
                  <dd className="inline text-ink-secondary">{workflow.inputsSummary}</dd>
                </div>
                <div>
                  <dt className="inline font-semibold text-ink">Outputs: </dt>
                  <dd className="inline text-ink-secondary">{workflow.outputsSummary}</dd>
                </div>
              </dl>
            </div>

            <div className="mt-5">
              <Link
                href={workflow.href}
                className="inline-flex items-center justify-center rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-accent-hover"
              >
                Open {workflow.shortTitle}
              </Link>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
