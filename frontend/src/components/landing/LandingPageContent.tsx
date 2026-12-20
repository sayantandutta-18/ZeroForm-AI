import Link from "next/link";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui";
import { WORKFLOW_MODULES } from "@/features";

interface LandingPageContentProps {
  appName: string;
  persistenceProvider: string;
  aiProvider: string;
}

const HOW_IT_WORKS_STEPS = [
  {
    step: "01",
    title: "Scan It",
    detail:
      "Bring course catalogues, student rosters, or room layouts via CSV or structured input.",
  },
  {
    step: "02",
    title: "Say It",
    detail:
      "State scheduling rules in plain text or browser speech and confirm parsed constraints.",
  },
  {
    step: "03",
    title: "Drag It",
    detail: "Adjust visual cards or use keyboard moves while deterministic rules check conflicts.",
  },
  {
    step: "04",
    title: "Publish It",
    detail: "Review validation evidence, approve a version, and export clean PDF or ICS schedules.",
  },
] as const;

const TRUST_GUARANTEES = [
  {
    title: "AI Proposes; Deterministic Code Validates",
    badge: "Rule Engine",
    variant: "accent" as const,
    body: "AI assists with extraction and rule proposals, while deterministic TypeScript validators check modeled hard constraints and report exact conflicts.",
  },
  {
    title: "Human Review Before Publication",
    badge: "Approval Gate",
    variant: "success" as const,
    body: "Drafts are never auto-published. High-impact constraints require confirmation, and published plan versions remain immutable.",
  },
  {
    title: "Explicit Scope & Privacy Boundaries",
    badge: "Data Policy",
    variant: "info" as const,
    body: "Sensitive attributes are disabled by default and never inferred from names or photos. Validation guarantees cover only explicitly modeled constraints.",
  },
] as const;

export function LandingPageContent({
  appName,
  persistenceProvider,
  aiProvider,
}: LandingPageContentProps) {
  return (
    <div className="space-y-10">
      {/* Hero Section inspired by public/ZeroForm AI.pdf */}
      <section
        aria-labelledby="hero-heading"
        className="overflow-hidden rounded-2xl border border-white/10 bg-nav p-6 text-ink-inverse shadow-lg sm:p-8 lg:p-10"
      >
        <div className="grid items-center gap-8 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded-full border border-accent-bright/30 bg-accent-bright/15 px-3 py-1 text-xs font-semibold text-accent-bright">
                AI Campus Platform
              </span>
              <span className="text-xs font-semibold uppercase tracking-widest text-slate-300">
                The Future of Campus Management
              </span>
            </div>

            <h1
              id="hero-heading"
              className="text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-5xl"
            >
              Campus <span className="text-accent-bright">Reimagined</span>
            </h1>

            <p className="max-w-2xl text-sm leading-relaxed text-slate-200 sm:text-base">
              Intelligent campus operations workspace assisted by AI. Simplify academic planning,
              student team formation, examination seating, and faculty scheduling with deterministic
              validation.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/workspace"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-accent px-5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-accent-hover"
              >
                <span>Explore Platform</span>
                <span aria-hidden="true">→</span>
              </Link>
              <a
                href="#how-it-works"
                className="inline-flex h-11 items-center justify-center rounded-lg border border-white/25 bg-white/10 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/20"
              >
                Learn more
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2 text-xs text-slate-300">
              <span>
                Runtime: <strong className="text-white">{persistenceProvider}</strong> persistence
              </span>
              <span aria-hidden="true">•</span>
              <span>
                AI adapter: <strong className="text-white">{aiProvider}</strong>
              </span>
              <span aria-hidden="true">•</span>
              <Link
                href="/?simulate=loading"
                prefetch={false}
                className="underline decoration-white/30 underline-offset-2 hover:text-white"
              >
                Loading Check
              </Link>
              <Link
                href="/?simulate=error"
                prefetch={false}
                className="underline decoration-white/30 underline-offset-2 hover:text-white"
              >
                Error Boundary
              </Link>
            </div>
          </div>

          {/* Visual Workspace Preview Mockup */}
          <div className="lg:col-span-5">
            <div className="rounded-xl border border-white/15 bg-slate-900/90 p-4 shadow-md">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-accent-bright" aria-hidden="true" />
                  <span className="text-xs font-semibold text-white">{appName} Workspace</span>
                </div>
                <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                  Deterministic Check
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
                {WORKFLOW_MODULES.map((flow, index) => (
                  <div key={flow.id} className="rounded-lg border border-white/10 bg-white/5 p-2.5">
                    <p className="font-mono text-[10px] text-accent-bright">0{index + 1}</p>
                    <p className="mt-0.5 font-semibold text-white">{flow.shortTitle}</p>
                    <p className="mt-1 text-[11px] text-slate-300">Schema + solver ready</p>
                  </div>
                ))}
              </div>

              <div className="mt-3 rounded-lg border border-accent-bright/25 bg-accent-bright/10 px-3 py-2 text-xs text-slate-100">
                <span className="font-semibold text-accent-bright">Pipeline:</span> Import → Review
                → Validate → Human Approval → Export
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Four Workflows Grid */}
      <section id="workflows" aria-labelledby="workflows-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-accent">
              Core Modules
            </p>
            <h2 id="workflows-heading" className="mt-1 text-2xl font-bold tracking-tight text-ink">
              Everything Your Campus Needs
            </h2>
            <p className="mt-1 text-sm text-ink-secondary">
              Four structured tools. One connected platform.
            </p>
          </div>
          <Link href="/workspace" className="text-sm font-semibold text-accent hover:underline">
            Open Workspace Hub →
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {WORKFLOW_MODULES.map((workflow, index) => (
            <Link key={workflow.id} href={workflow.href} className="group block rounded-xl">
              <Card className="h-full transition-colors group-hover:border-accent group-hover:bg-accent-soft/30">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-accent">
                      0{index + 1} — {workflow.shortTitle}
                    </span>
                    <Badge variant="neutral">Workflow</Badge>
                  </div>
                  <CardTitle className="mt-1.5 group-hover:text-accent">{workflow.title}</CardTitle>
                  <CardDescription>{workflow.summary}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-1.5 text-xs text-ink-secondary">
                  <p>
                    <strong className="text-ink">Inputs:</strong> {workflow.inputsSummary}
                  </p>
                  <p>
                    <strong className="text-ink">Outputs:</strong> {workflow.outputsSummary}
                  </p>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      {/* How It Works Section */}
      <section
        id="how-it-works"
        aria-labelledby="how-it-works-heading"
        className="rounded-2xl border border-border-subtle bg-surface p-6 shadow-sm sm:p-8"
      >
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent">How It Works</p>
          <h2 id="how-it-works-heading" className="mt-1 text-2xl font-bold tracking-tight text-ink">
            From Manual to Intelligent
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            A four-stage workflow designed to reduce repetitive data entry while keeping human
            review in control.
          </p>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {HOW_IT_WORKS_STEPS.map((item) => (
            <div key={item.step} className="rounded-xl border border-border-subtle bg-canvas p-4">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-nav font-mono text-xs font-bold text-accent-bright">
                {item.step}
              </span>
              <h3 className="mt-3 text-base font-semibold text-ink">{item.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Trust & Limitations Section */}
      <section aria-labelledby="trust-heading" className="space-y-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-accent">
            Trust &amp; Limitations
          </p>
          <h2 id="trust-heading" className="mt-1 text-2xl font-bold tracking-tight text-ink">
            Built for Verifiable Academic Planning
          </h2>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {TRUST_GUARANTEES.map((item) => (
            <Card key={item.title}>
              <CardHeader>
                <Badge variant={item.variant}>{item.badge}</Badge>
                <CardTitle className="mt-2">{item.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm leading-relaxed text-ink-secondary">{item.body}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Bottom CTA Banner */}
      <section
        aria-labelledby="cta-heading"
        className="rounded-2xl border border-border-subtle bg-surface p-6 text-center shadow-sm sm:p-8"
      >
        <h2 id="cta-heading" className="text-2xl font-bold tracking-tight text-ink">
          Ready for a Smarter Campus?
        </h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-ink-secondary">
          Less complexity. Better coordination. Start with synthetic demo data or your own CSV
          rosters inside the workspace.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Link
            href="/workspace"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-accent px-6 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-accent-hover"
          >
            <span>Experience {appName}</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
    </div>
  );
}
