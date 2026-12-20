import type { Metadata } from "next";
import Link from "next/link";
import { FormValidationShowcase } from "@/components/ui/FormValidationShowcase";
import { PrimitivesShowcase } from "@/components/ui/PrimitivesShowcase";
import { ShellLoadingState } from "@/components";
import { WORKFLOW_MODULES } from "@/features";
import { getPublicEnv } from "@/lib/env.public";
import { getSafeEnvSummary, getServerEnv } from "@/lib/env.server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ZeroForm AI — Multimodal Academic Operations Workspace",
  description:
    "Scan documents, state scheduling constraints, adjust visual plans, and validate outputs deterministically across four academic workflows.",
  robots: {
    index: true,
    follow: true,
  },
};

interface HomePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const publicEnv = getPublicEnv();
  const safeRuntime = getSafeEnvSummary(getServerEnv());
  const params = await searchParams;
  const simulate = typeof params.simulate === "string" ? params.simulate : undefined;

  if (publicEnv.demoMode && simulate === "error") {
    throw new Error("Simulated CP-09 route error boundary check.");
  }

  if (publicEnv.demoMode && simulate === "loading") {
    return (
      <div className="space-y-4">
        <ShellLoadingState label="Simulated loading state preview..." />
        <div>
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-lg border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
          >
            Exit Loading Preview
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-border-subtle bg-surface p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-accent">
              CP-10 Route Map &amp; Navigation
            </p>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {publicEnv.appName}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-secondary">
              Zero Forms. Zero Dropdowns. Scan documents, state constraints, adjust visual cards,
              and run deterministic validation across four core institutional workflows.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/workspace"
              className="inline-flex items-center justify-center rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-accent-hover"
            >
              Enter Workspace
            </Link>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-border-subtle pt-4 text-xs text-ink-muted">
          <span>
            Runtime: <strong className="text-ink">{safeRuntime.persistenceProvider}</strong>{" "}
            persistence, <strong className="text-ink">{safeRuntime.aiProvider}</strong> AI fallback
          </span>
          <span aria-hidden="true">•</span>
          <Link
            href="/?simulate=loading"
            prefetch={false}
            className="font-medium text-accent hover:underline"
          >
            Loading Preview
          </Link>
          <span aria-hidden="true">•</span>
          <Link
            href="/?simulate=error"
            prefetch={false}
            className="font-medium text-danger hover:underline"
          >
            Error Boundary Check
          </Link>
          <span aria-hidden="true">•</span>
          <Link
            href="/unknown-route-check"
            prefetch={false}
            className="font-medium text-warning hover:underline"
          >
            404 Check
          </Link>
        </div>
      </section>

      <section aria-labelledby="workflows-grid-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="workflows-grid-heading" className="text-base font-semibold text-ink">
            Four Core Institutional Workflows
          </h2>
          <Link href="/workspace" className="text-xs font-semibold text-accent hover:underline">
            View Workspace Hub →
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {WORKFLOW_MODULES.map((workflow) => (
            <Link
              key={workflow.id}
              href={workflow.href}
              className="group rounded-xl border border-border-subtle bg-surface p-5 shadow-sm transition-colors hover:border-accent hover:bg-accent-soft/40"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-ink group-hover:text-accent">
                  {workflow.title}
                </h3>
                <span className="font-mono text-xs text-ink-muted">{workflow.href}</span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{workflow.summary}</p>
            </Link>
          ))}
        </div>
      </section>

      <PrimitivesShowcase />

      <FormValidationShowcase />
    </div>
  );
}
