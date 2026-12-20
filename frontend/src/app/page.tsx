import Link from "next/link";
import { ShellLoadingState } from "@/components";
import { BREAKPOINTS, ELEVATION, RADII, THEME_STRATEGY } from "@/lib/design-tokens";
import { getPublicEnv } from "@/lib/env.public";
import { getSafeEnvSummary, getServerEnv } from "@/lib/env.server";

export const dynamic = "force-dynamic";

const SEMANTIC_SWATCHES = [
  {
    name: "Primary Accent",
    token: "--zf-accent",
    badge: "Active",
    surfaceClass: "bg-accent-soft border-accent/25 text-accent",
    dotClass: "bg-accent",
  },
  {
    name: "Valid / Success",
    token: "--zf-success",
    badge: "Validated",
    surfaceClass: "bg-success-bg border-[var(--zf-success-border)] text-success",
    dotClass: "bg-success",
  },
  {
    name: "Warning / Review",
    token: "--zf-warning",
    badge: "Needs Review",
    surfaceClass: "bg-warning-bg border-[var(--zf-warning-border)] text-warning",
    dotClass: "bg-warning",
  },
  {
    name: "Conflict / Danger",
    token: "--zf-danger",
    badge: "Blocked",
    surfaceClass: "bg-danger-bg border-[var(--zf-danger-border)] text-danger",
    dotClass: "bg-danger",
  },
] as const;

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
        <ShellLoadingState label="Simulated loading state preview (CP-09)..." />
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
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                CP-09 Shared Shell
              </p>
              <span className="rounded-full bg-surface-muted px-2 py-0.5 font-mono text-xs text-ink-secondary">
                {THEME_STRATEGY.defaultTheme}
              </span>
            </div>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {publicEnv.appName} Workspace Foundation
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-secondary">
              Unified navigation shell, responsive sidebar drawer, metadata defaults, loading
              skeleton, 404 route, and safe error boundaries. Persistence:{" "}
              <span className="font-mono text-ink">{safeRuntime.persistenceProvider}</span>; AI:{" "}
              <span className="font-mono text-ink">{safeRuntime.aiProvider}</span>.
            </p>
          </div>
          <a
            href="#token-matrix"
            className="inline-flex shrink-0 items-center justify-center rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-accent-hover"
          >
            Inspect Token Matrix
          </a>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-border-subtle pt-4 text-xs">
          <span className="font-semibold text-ink-secondary">Shell Boundary Checks:</span>
          <Link
            href="/?simulate=loading"
            prefetch={false}
            className="rounded-md border border-border-strong bg-surface-muted px-2.5 py-1.5 font-medium text-ink hover:bg-slate-200"
          >
            Preview Loading State
          </Link>
          <Link
            href="/?simulate=error"
            prefetch={false}
            className="rounded-md border border-[var(--zf-danger-border)] bg-danger-bg px-2.5 py-1.5 font-medium text-danger hover:bg-red-100"
          >
            Trigger Error Boundary
          </Link>
          <Link
            href="/unknown-route-check"
            prefetch={false}
            className="rounded-md border border-[var(--zf-warning-border)] bg-warning-bg px-2.5 py-1.5 font-medium text-warning hover:bg-amber-100"
          >
            Test 404 Page
          </Link>
        </div>
      </section>

      <section
        id="token-matrix"
        aria-labelledby="semantic-tokens-heading"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <h2 id="semantic-tokens-heading" className="sr-only">
          Semantic Color Tokens
        </h2>
        {SEMANTIC_SWATCHES.map((swatch) => (
          <div
            key={swatch.token}
            className="rounded-lg border border-border-subtle bg-surface p-4 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-ink">{swatch.name}</span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium ${swatch.surfaceClass}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${swatch.dotClass}`} />
                {swatch.badge}
              </span>
            </div>
            <p className="mt-2 font-mono text-xs text-ink-muted">{swatch.token}</p>
          </div>
        ))}
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <article className="rounded-lg border border-border-subtle bg-surface p-5 shadow-sm">
          <h2 className="text-base font-semibold text-ink">Typography Scale</h2>
          <div className="mt-3 space-y-2 border-t border-border-subtle pt-3">
            <p className="text-xl font-bold tracking-tight text-ink">Heading Large (20px+)</p>
            <p className="text-sm text-ink-secondary">
              Body text maintains calm legibility and WCAG AA contrast on light surfaces.
            </p>
            <p className="font-mono text-xs text-ink-muted">Monospace ID: CS-301 • Room B-204</p>
          </div>
        </article>

        <article className="rounded-lg border border-border-subtle bg-surface p-5 shadow-md">
          <h2 className="text-base font-semibold text-ink">Elevation &amp; Radius</h2>
          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-border-subtle pt-3 text-center text-xs">
            <div
              className="rounded-sm border border-border-subtle bg-surface-muted p-2.5 shadow-sm"
              style={{ borderRadius: RADII.sm }}
            >
              sm ({RADII.sm})
            </div>
            <div
              className="rounded-md border border-border-subtle bg-surface p-2.5 shadow-md"
              style={{ borderRadius: RADII.md, boxShadow: ELEVATION.md }}
            >
              md ({RADII.md})
            </div>
            <div
              className="rounded-lg border border-border-strong bg-surface p-2.5 shadow-lg"
              style={{ borderRadius: RADII.lg, boxShadow: ELEVATION.lg }}
            >
              lg ({RADII.lg})
            </div>
          </div>
        </article>

        <article className="rounded-lg border border-border-subtle bg-surface p-5 shadow-sm md:col-span-2 xl:col-span-1">
          <h2 className="text-base font-semibold text-ink">Responsive Breakpoints</h2>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-border-subtle pt-3 text-xs">
            {Object.entries(BREAKPOINTS).map(([key, px]) => (
              <div key={key} className="flex items-center justify-between">
                <dt className="font-mono font-medium text-ink">{key}</dt>
                <dd className="font-mono text-ink-muted">{px}px</dd>
              </div>
            ))}
          </dl>
        </article>
      </section>
    </div>
  );
}
