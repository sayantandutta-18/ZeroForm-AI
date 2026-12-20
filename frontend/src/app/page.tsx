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

export default function HomePage() {
  const publicEnv = getPublicEnv();
  const safeRuntime = getSafeEnvSummary(getServerEnv());

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="bg-nav text-ink-inverse border-b border-white/10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <span
              className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-accent-bright/15 text-sm font-bold text-accent-bright ring-1 ring-accent-bright/30"
              aria-hidden="true"
            >
              ZF
            </span>
            <div>
              <p className="text-sm font-semibold tracking-tight">{publicEnv.appName}</p>
              <p className="text-xs text-slate-300">Institutional Design System Baseline</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-white/10 px-2.5 py-1 font-medium text-slate-100">
              {publicEnv.demoMode ? "Local Demo Mode" : "Configured Mode"}
            </span>
            <span className="rounded-full bg-accent-bright/15 px-2.5 py-1 font-mono text-accent-bright">
              {THEME_STRATEGY.defaultTheme}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <section className="rounded-xl border border-border-subtle bg-surface p-5 shadow-sm sm:p-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                CP-08 Design Foundation
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                {publicEnv.appName} Token System
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-secondary">
                Global typography, spacing, surface hierarchy, semantic status colors, radii,
                elevation shadows, focus rings, and responsive breakpoints. Persistence:{" "}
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
        </section>

        <section
          id="token-matrix"
          aria-labelledby="semantic-tokens-heading"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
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

        <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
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

          <article className="rounded-lg border border-border-subtle bg-surface p-5 shadow-sm md:col-span-2 lg:col-span-1">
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
      </main>
    </div>
  );
}
