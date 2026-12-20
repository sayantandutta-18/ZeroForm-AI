import Link from "next/link";
import { WORKFLOW_MODULES } from "@/features";

interface LandingPageContentProps {
  appName: string;
  persistenceProvider: string;
  aiProvider: string;
}

const WORKFLOW_CARD_META: Readonly<
  Record<
    string,
    {
      number: string;
      displayTitle: string;
      accent: string;
      glow: string;
      icon: "calendar" | "grid" | "users" | "clock";
    }
  >
> = {
  "course-planner": {
    number: "01",
    displayTitle: "CBCS Planner",
    accent: "from-[#4b2391]/95 via-[#3d1b7a]/95 to-[#2b125c]/95",
    glow: "hover:border-violet-400/70 hover:shadow-[0_0_28px_rgba(139,92,246,0.35)]",
    icon: "calendar",
  },
  "student-arrangement": {
    number: "02",
    displayTitle: "Student Team Builder",
    accent: "from-[#3b2189]/95 via-[#2e1772]/95 to-[#210f54]/95",
    glow: "hover:border-cyan-400/70 hover:shadow-[0_0_28px_rgba(34,211,238,0.3)]",
    icon: "grid",
  },
  "exam-seating": {
    number: "03",
    displayTitle: "Exam Seating Arrangement",
    accent: "from-[#4a1e8f]/95 via-[#36166e]/95 to-[#240d4f]/95",
    glow: "hover:border-fuchsia-400/70 hover:shadow-[0_0_28px_rgba(217,70,239,0.32)]",
    icon: "users",
  },
  "teacher-schedule": {
    number: "04",
    displayTitle: "Teacher Schedule",
    accent: "from-[#3f1f84]/95 via-[#2f1669]/95 to-[#1f0d49]/95",
    glow: "hover:border-emerald-400/70 hover:shadow-[0_0_28px_rgba(52,211,153,0.3)]",
    icon: "clock",
  },
};

const HOW_IT_WORKS_STEPS = [
  {
    step: "1",
    title: "Scan It",
    detail: "Bring your information into the platform via CSV rosters or structured uploads.",
    icon: "scan" as const,
  },
  {
    step: "2",
    title: "Say It",
    detail: "Use simple plain-text or voice instructions to propose scheduling rules.",
    icon: "mic" as const,
  },
  {
    step: "3",
    title: "Drag It",
    detail: "Organize and adjust your visual plans while deterministic rules check conflicts.",
    icon: "drag" as const,
  },
  {
    step: "4",
    title: "Publish It",
    detail: "Finalize validation evidence and share clean CSV, print HTML, or ICS exports.",
    icon: "publish" as const,
  },
] as const;

const TRUST_GUARANTEES = [
  {
    title: "AI Proposes; Deterministic Code Validates",
    badge: "Rule Engine",
    chipClass: "border-cyan-400/40 bg-cyan-400/15 text-cyan-200",
    body: "AI assists with extraction and rule proposals, while deterministic TypeScript validators check modeled hard constraints and report exact conflicts.",
  },
  {
    title: "Human Review Before Publication",
    badge: "Approval Gate",
    chipClass: "border-emerald-400/40 bg-emerald-400/15 text-emerald-200",
    body: "Drafts are never auto-published. High-impact constraints require confirmation, and published plan versions remain immutable.",
  },
  {
    title: "Explicit Scope & Privacy Boundaries",
    badge: "Data Policy",
    chipClass: "border-fuchsia-400/40 bg-fuchsia-400/15 text-fuchsia-200",
    body: "Sensitive attributes are disabled by default and never inferred from names or photos. Validation guarantees cover only explicitly modeled constraints.",
  },
] as const;

function CloverDecor({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 180 180" fill="none" aria-hidden="true" className={className}>
      <defs>
        <radialGradient id="zf-clover-grad" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#c4b5fd" stopOpacity="0.95" />
          <stop offset="50%" stopColor="#7c3aed" stopOpacity="0.7" />
          <stop offset="100%" stopColor="#0f766e" stopOpacity="0.55" />
        </radialGradient>
      </defs>
      <circle cx="62" cy="56" r="42" fill="url(#zf-clover-grad)" />
      <circle cx="118" cy="60" r="38" fill="url(#zf-clover-grad)" />
      <circle cx="62" cy="118" r="38" fill="url(#zf-clover-grad)" />
      <circle cx="118" cy="118" r="42" fill="url(#zf-clover-grad)" />
    </svg>
  );
}

function WorkflowIcon({ kind }: { kind: "calendar" | "grid" | "users" | "clock" }) {
  if (kind === "calendar") {
    return (
      <svg className="h-9 w-9 text-violet-200" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect x="4" y="7" width="24" height="21" rx="4" stroke="currentColor" strokeWidth="2.2" />
        <path
          d="M4 13h24M11 4v6M21 4v6M10 18h3M15 18h3M20 18h2M10 23h3M15 23h3"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (kind === "grid") {
    return (
      <svg className="h-9 w-9" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect x="4" y="4" width="10" height="10" rx="2.5" fill="#c084fc" />
        <rect x="18" y="4" width="10" height="10" rx="2.5" fill="#38bdf8" />
        <rect x="4" y="18" width="10" height="10" rx="2.5" fill="#fb7185" />
        <rect x="18" y="18" width="10" height="10" rx="2.5" fill="#34d399" />
      </svg>
    );
  }
  if (kind === "users") {
    return (
      <svg className="h-9 w-9 text-fuchsia-200" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <circle cx="16" cy="11" r="4.5" fill="currentColor" />
        <circle cx="7.5" cy="14" r="3.2" fill="currentColor" opacity="0.7" />
        <circle cx="24.5" cy="14" r="3.2" fill="currentColor" opacity="0.7" />
        <path
          d="M8 26c0-4 3.6-7 8-7s8 3 8 7M2 25c0-2.8 2.2-5 5-5M30 25c0-2.8-2.2-5-5-5"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg className="h-9 w-9 text-emerald-200" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect x="5" y="4" width="16" height="22" rx="3" stroke="currentColor" strokeWidth="2.2" />
      <path
        d="M9 10h8M9 15h8M9 20h4"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="23" cy="22" r="5.5" fill="#1e1040" stroke="currentColor" strokeWidth="2.2" />
      <path d="M23 19.5V22l1.8 1.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

function StepIcon({ icon }: { icon: "scan" | "mic" | "drag" | "publish" }) {
  if (icon === "scan") {
    return (
      <svg className="h-7 w-7 text-violet-200" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <path
          d="M4 9V6a2 2 0 0 1 2-2h3M19 4h3a2 2 0 0 1 2 2v3M24 19v3a2 2 0 0 1-2 2h-3M9 24H6a2 2 0 0 1-2-2v-3"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M7 14s2.8-4.5 7-4.5S21 14 21 14s-2.8 4.5-7 4.5S7 14 7 14Z"
          stroke="currentColor"
          strokeWidth="1.8"
        />
        <circle cx="14" cy="14" r="2.2" fill="currentColor" />
      </svg>
    );
  }
  if (icon === "mic") {
    return (
      <svg className="h-7 w-7 text-cyan-200" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect x="10" y="4" width="8" height="13" rx="4" stroke="currentColor" strokeWidth="2" />
        <path
          d="M6.5 13a7.5 7.5 0 0 0 15 0M14 20.5V24M10 24h8"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (icon === "drag") {
    return (
      <svg className="h-7 w-7 text-fuchsia-200" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <path
          d="M4 8a2 2 0 0 1 2-2h5l2 2.5h9a2 2 0 0 1 2 2V20a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8Z"
          stroke="currentColor"
          strokeWidth="2"
        />
        <path
          d="M15 15l7 3-3 1-1.5 3.5L15 15Z"
          fill="currentColor"
          stroke="currentColor"
          strokeWidth="0.6"
        />
      </svg>
    );
  }
  return (
    <svg className="h-7 w-7 text-emerald-200" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <rect x="4" y="13" width="20" height="10" rx="2.5" stroke="currentColor" strokeWidth="2" />
      <path d="M8 18h12" stroke="currentColor" strokeWidth="2" strokeDasharray="2 2.2" />
      <path
        d="M9 10V8a5 5 0 0 1 10 0v2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function LandingPageContent({
  appName,
  persistenceProvider,
  aiProvider,
}: LandingPageContentProps) {
  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[#040308] text-slate-100">
      {/* ---------- 1. Vibrant Colorful Hero (inspired by ZeroForm AI PDF) ---------- */}
      <section
        aria-labelledby="hero-heading"
        className="relative overflow-hidden px-6 pt-7 pb-16 sm:px-10 lg:px-14 lg:pb-24"
        style={{
          background:
            "radial-gradient(62% 72% at 62% 16%, rgba(45, 212, 191, 0.28) 0%, rgba(15, 23, 42, 0.4) 48%, rgba(4, 3, 8, 1) 100%), radial-gradient(50% 60% at 88% 82%, rgba(124, 58, 237, 0.65) 0%, rgba(76, 29, 149, 0.28) 45%, rgba(4, 3, 8, 0) 78%), radial-gradient(45% 55% at 15% 42%, rgba(16, 185, 129, 0.22) 0%, rgba(4, 3, 8, 0) 72%), #070a14",
        }}
      >
        <CloverDecor className="pointer-events-none absolute -right-12 -bottom-14 h-52 w-52 opacity-80 blur-[1px] sm:h-64 sm:w-64" />
        <div className="mx-auto max-w-7xl">
          {/* Top bar */}
          <div className="relative z-10 flex items-center justify-between gap-4">
            <span className="font-mono text-sm font-bold tracking-[0.2em] text-white uppercase">
              {appName}
            </span>
            <span className="rounded-full border border-white/25 bg-white/10 px-4 py-1.5 text-xs font-semibold text-white backdrop-blur-md">
              AI Campus Platform
            </span>
          </div>

          <p className="relative z-10 mt-8 text-center text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-200/90">
            The Future of Campus Management
          </p>

          <div className="relative z-10 mt-8 grid items-center gap-10 lg:grid-cols-12">
            {/* Left hero copy */}
            <div className="text-center lg:col-span-6 lg:text-left">
              <h1
                id="hero-heading"
                className="font-serif text-5xl font-medium leading-[1.02] tracking-tight sm:text-6xl lg:text-[4.25rem]"
              >
                <span className="block text-[#ece8ff]">Campus</span>
                <span className="block bg-gradient-to-r from-[#d8b4fe] via-[#a78bfa] to-[#67e8f9] bg-clip-text text-transparent">
                  Reimagined
                </span>
              </h1>

              <p className="mx-auto mt-5 max-w-md text-sm leading-relaxed text-slate-200/90 sm:text-base lg:mx-0">
                Intelligent campus management powered by AI. Simplify academic planning, team
                formation, examination seating, and scheduling with deterministic validation.
              </p>

              <div className="mt-8 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
                <Link
                  href="/workspace"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#7c3aed] to-[#9333ea] px-6 text-sm font-semibold text-white shadow-[0_0_24px_rgba(124,58,237,0.55)] transition-transform hover:scale-[1.02] hover:from-[#6d28d9] hover:to-[#7e22ce]"
                >
                  <span>Explore Platform</span>
                  <span aria-hidden="true">→</span>
                </Link>
                <a
                  href="#how-it-works"
                  className="inline-flex h-11 items-center justify-center rounded-full bg-white px-6 text-sm font-semibold text-[#2e1065] shadow-sm transition-colors hover:bg-violet-50"
                >
                  Learn more
                </a>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3 text-xs text-slate-300/90 lg:justify-start">
                <span>
                  Runtime: <strong className="text-white">{persistenceProvider}</strong>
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

            {/* Right glowing dashboard monitor preview */}
            <div className="relative lg:col-span-6">
              <div className="relative rounded-2xl border border-violet-300/35 bg-[#090d1f]/90 p-3 shadow-[0_24px_70px_rgba(124,58,237,0.38)] backdrop-blur-md">
                <div className="rounded-xl border border-white/10 bg-[#0b1024] p-4">
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-rose-400" aria-hidden="true" />
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-400" aria-hidden="true" />
                      <span
                        className="h-2.5 w-2.5 rounded-full bg-emerald-400"
                        aria-hidden="true"
                      />
                      <span className="ml-2 font-mono text-[11px] text-slate-300">
                        {appName} Live Control
                      </span>
                    </div>
                    <span className="rounded-full border border-emerald-400/40 bg-emerald-400/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-200">
                      Deterministic Check
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-12 gap-3">
                    {/* Chart Card */}
                    <div className="col-span-7 rounded-lg border border-white/10 bg-white/[0.04] p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                        Schedule Utilization
                      </p>
                      <div className="mt-3 flex h-24 items-end justify-between gap-1.5">
                        {[42, 64, 55, 82, 71, 90, 68].map((height, idx) => (
                          <div
                            key={idx}
                            className="w-full rounded-t bg-gradient-to-t from-violet-600 via-fuchsia-400 to-cyan-300"
                            style={{ height: `${height}%` }}
                          />
                        ))}
                      </div>
                    </div>

                    {/* Donut Card */}
                    <div className="col-span-5 flex flex-col items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] p-3">
                      <div
                        className="flex h-20 w-20 items-center justify-center rounded-full"
                        style={{
                          background:
                            "conic-gradient(#22d3ee 0deg 145deg, #a855f7 145deg 275deg, #34d399 275deg 360deg)",
                        }}
                      >
                        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#0b1024] font-mono text-[11px] font-bold text-white">
                          4/4
                        </div>
                      </div>
                      <p className="mt-2 text-[10px] font-medium text-slate-300">Workflows Ready</p>
                    </div>
                  </div>

                  {/* Module Mini Strip */}
                  <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {WORKFLOW_MODULES.map((mod, idx) => (
                      <div
                        key={mod.id}
                        className="rounded-lg border border-white/10 bg-gradient-to-br from-violet-500/20 to-cyan-500/10 p-2"
                      >
                        <p className="font-mono text-[9px] text-cyan-200">0{idx + 1}</p>
                        <p className="mt-0.5 whitespace-nowrap text-[11px] font-semibold text-white">
                          {mod.routeSlug.split("-")[0]?.replace(/^./, (c) => c.toUpperCase()) ??
                            mod.shortTitle}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="mx-auto mt-2.5 h-1.5 w-24 rounded-full bg-gradient-to-r from-violet-500 via-cyan-400 to-emerald-400 opacity-70" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- 2. Everything Your Campus Needs (2×2 Vibrant Purple Cards) ---------- */}
      <section
        id="workflows"
        aria-labelledby="workflows-heading"
        className="relative overflow-hidden px-6 py-20 sm:px-10 lg:px-14"
      >
        <CloverDecor className="pointer-events-none absolute -right-14 top-16 h-48 w-48 opacity-45" />
        <CloverDecor className="pointer-events-none absolute -left-16 bottom-10 h-44 w-44 opacity-35" />

        <div className="relative z-10 mx-auto max-w-7xl">
          <h2
            id="workflows-heading"
            className="text-3xl font-bold tracking-tight text-white sm:text-4xl"
          >
            Everything Your Campus Needs
          </h2>
          <p className="mt-2 text-sm text-slate-300 sm:text-base">
            Four intelligent tools. One connected platform.
          </p>

          <div className="mt-10 grid gap-5 sm:grid-cols-2">
            {WORKFLOW_MODULES.map((workflow, index) => {
              const meta = WORKFLOW_CARD_META[workflow.id] ?? {
                number: `0${index + 1}`,
                displayTitle: workflow.title,
                accent: "from-[#4b2391]/95 to-[#2b125c]/95",
                glow: "hover:border-violet-400/70",
                icon: "calendar" as const,
              };
              return (
                <Link
                  key={workflow.id}
                  href={workflow.href}
                  className={`group flex h-full flex-col justify-between rounded-2xl border border-violet-300/20 bg-gradient-to-br p-6 transition-all duration-200 ${meta.accent} ${meta.glow}`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="font-mono text-xs font-semibold text-violet-200">
                        {meta.number} — {meta.displayTitle}
                      </p>
                      <h3 className="mt-1.5 text-xl font-bold text-white">{workflow.title}</h3>
                    </div>
                    <div className="shrink-0">
                      <WorkflowIcon kind={meta.icon} />
                    </div>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-violet-100/85">
                    {workflow.summary}
                  </p>
                  <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-3 text-xs text-violet-200/90">
                    <span className="truncate">{workflow.outputsSummary}</span>
                    <span className="ml-2 shrink-0 font-semibold text-white transition-transform group-hover:translate-x-1">
                      Open →
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* ---------- 3. From Manual to Intelligent (4 Stacked Rows + Interactive Visual) ---------- */}
      <section
        id="how-it-works"
        aria-labelledby="how-it-works-heading"
        className="relative px-6 py-16 sm:px-10 lg:px-14"
        style={{
          background:
            "radial-gradient(50% 60% at 10% 35%, rgba(124, 58, 237, 0.22) 0%, rgba(4, 3, 8, 0) 70%), radial-gradient(45% 55% at 90% 65%, rgba(34, 211, 238, 0.14) 0%, rgba(4, 3, 8, 0) 70%)",
        }}
      >
        <div className="mx-auto max-w-7xl">
          <div className="max-w-xl">
            <h2
              id="how-it-works-heading"
              className="text-3xl font-bold tracking-tight text-white sm:text-4xl"
            >
              From Manual to Intelligent
            </h2>
            <p className="mt-2 text-sm text-slate-300 sm:text-base">
              A simple workflow designed to make campus operations smoother.
            </p>
          </div>

          <div className="mt-10 grid items-center gap-8 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              {HOW_IT_WORKS_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="flex items-center justify-between gap-4 rounded-2xl border border-violet-300/20 bg-gradient-to-r from-[#3f1d7c]/95 via-[#321566]/95 to-[#230e4a]/95 px-6 py-4 transition-colors hover:border-violet-300/50"
                >
                  <div>
                    <h3 className="text-base font-bold text-white sm:text-lg">
                      {item.step}. {item.title}
                    </h3>
                    <p className="mt-1 text-xs text-violet-100/80 sm:text-sm">{item.detail}</p>
                  </div>
                  <div className="shrink-0">
                    <StepIcon icon={item.icon} />
                  </div>
                </div>
              ))}
            </div>

            {/* Right interactive tablet mockup */}
            <div className="lg:col-span-5">
              <div className="rounded-3xl border border-white/15 bg-gradient-to-br from-[#e0e7ff] via-[#f5f3ff] to-[#cffafe] p-5 text-slate-900 shadow-[0_20px_60px_rgba(103,232,249,0.18)]">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <span className="text-xs font-bold text-violet-900">Timetable Board · Live</span>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                    0 Hard Conflicts
                  </span>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 text-[11px]">
                  {[
                    { day: "Mon 09:00", label: "CS-101", cls: "bg-violet-600 text-white" },
                    { day: "Mon 11:00", label: "Hall A", cls: "bg-cyan-500 text-white" },
                    { day: "Tue 10:00", label: "Pod 3", cls: "bg-fuchsia-600 text-white" },
                    { day: "Tue 14:00", label: "Lab B2", cls: "bg-emerald-600 text-white" },
                    { day: "Wed 09:00", label: "MA-204", cls: "bg-indigo-600 text-white" },
                    { day: "Thu 13:00", label: "Exam R4", cls: "bg-amber-500 text-white" },
                  ].map((slot) => (
                    <div
                      key={slot.day}
                      className="rounded-xl border border-slate-200 bg-white p-2.5"
                    >
                      <p className="font-mono text-[9px] text-slate-500">{slot.day}</p>
                      <p
                        className={`mt-1.5 whitespace-nowrap rounded-md px-2 py-1 text-center font-semibold ${slot.cls}`}
                      >
                        {slot.label}
                      </p>
                    </div>
                  ))}
                </div>
                <p className="mt-4 rounded-xl bg-white/80 px-3 py-2 text-[11px] font-medium text-slate-700">
                  Pipeline: Import → Review → Validate → Human Approval → Export
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- 4. Trust & Limitations ---------- */}
      <section aria-labelledby="trust-heading" className="px-6 py-14 sm:px-10 lg:px-14">
        <div className="mx-auto max-w-7xl">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">
            Trust &amp; Limitations
          </p>
          <h2
            id="trust-heading"
            className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl"
          >
            Built for Verifiable Academic Planning
          </h2>
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {TRUST_GUARANTEES.map((item) => (
              <div
                key={item.title}
                className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur-sm"
              >
                <span
                  className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${item.chipClass}`}
                >
                  {item.badge}
                </span>
                <h3 className="mt-3 text-base font-bold text-white">{item.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-300 sm:text-sm">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- 5. Closing CTA & Brand Footer Bar ---------- */}
      <section
        aria-labelledby="cta-heading"
        className="relative overflow-hidden px-6 pt-14 pb-12 sm:px-10 lg:px-14"
      >
        <CloverDecor className="pointer-events-none absolute -right-10 -bottom-10 h-44 w-44 opacity-55" />

        <div className="relative z-10 mx-auto max-w-7xl flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
          <div>
            <h2
              id="cta-heading"
              className="text-3xl font-bold tracking-tight text-white sm:text-4xl"
            >
              Ready for a Smarter Campus?
            </h2>
            <p className="mt-2 max-w-md text-sm text-slate-300">
              Less complexity. Better coordination. Smarter academic management.
            </p>
          </div>
          <Link
            href="/workspace"
            className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#7c3aed] to-[#9333ea] px-8 text-sm font-semibold text-white shadow-[0_0_28px_rgba(124,58,237,0.55)] transition-transform hover:scale-[1.02]"
          >
            <span>Experience {appName}</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>

        <div className="relative z-10 mx-auto mt-12 max-w-7xl border-t border-violet-400/50 pt-6 text-xs text-slate-300">
          <p className="font-mono text-sm font-bold uppercase tracking-[0.2em] text-white">
            {appName}
          </p>
          <p className="mt-1">Intelligent Campus Management · 2026</p>
        </div>
      </section>
    </div>
  );
}
