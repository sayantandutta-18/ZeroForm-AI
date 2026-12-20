"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { PRIMARY_NAV_ITEMS, WORKFLOW_NAV_ITEMS } from "@/lib/routes";
import { Breadcrumbs } from "./Breadcrumbs";

interface AppShellProps {
  appName: string;
  demoMode: boolean;
  children: ReactNode;
}

export function AppShell({ appName, demoMode, children }: AppShellProps) {
  const pathname = usePathname();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileNavOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileNavOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileNavOpen]);

  function isRouteActive(href: string): boolean {
    if (href === "/") {
      return pathname === "/";
    }
    return pathname === href;
  }

  const navContent = (
    <nav aria-label="Primary navigation" className="flex h-full flex-col justify-between p-4">
      <div className="space-y-6">
        <div>
          <p className="px-2.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Platform
          </p>
          <ul className="mt-2 space-y-1">
            {PRIMARY_NAV_ITEMS.filter((item) => item.href !== "/").map((item) => {
              const active = isRouteActive(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      active
                        ? "bg-nav-hover text-white ring-1 ring-accent-bright/40"
                        : "text-slate-200 hover:bg-nav-hover hover:text-white"
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                    <span className="ml-2 shrink-0 font-mono text-[11px] text-accent-bright">
                      {item.badge}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        <div>
          <p className="px-2.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Core Workflows
          </p>
          <ul className="mt-2 space-y-1">
            {WORKFLOW_NAV_ITEMS.map((item) => {
              const active = isRouteActive(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      active
                        ? "bg-nav-hover text-white ring-1 ring-accent-bright/40"
                        : "text-slate-200 hover:bg-nav-hover hover:text-white"
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                    {active ? (
                      <span
                        aria-hidden="true"
                        className="ml-2 h-2 w-2 shrink-0 rounded-full bg-accent-bright"
                      />
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <div className="rounded-lg border border-white/10 bg-white/5 p-3 text-xs text-slate-300">
        <p className="font-semibold text-white">Route Navigation</p>
        <p className="mt-1 leading-relaxed text-slate-300">
          All 6 entry routes are active with URL refresh and breadcrumb tracking.
        </p>
      </div>
    </nav>
  );

  if (pathname === "/") {
    return (
      <main id="main-content" className="min-h-screen w-full bg-[#040308] text-slate-100">
        {children}
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-accent focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      <header
        data-print-hidden="true"
        className="sticky top-0 z-30 border-b border-white/10 bg-nav text-ink-inverse"
      >
        <div className="flex h-[var(--zf-topbar-height)] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-expanded={mobileNavOpen}
              aria-controls="mobile-sidebar-drawer"
              aria-label={mobileNavOpen ? "Close navigation menu" : "Open navigation menu"}
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-white/15 bg-white/5 text-white hover:bg-nav-hover lg:hidden"
            >
              <span aria-hidden="true" className="text-base leading-none">
                {mobileNavOpen ? "✕" : "☰"}
              </span>
            </button>

            <Link href="/" className="flex items-center gap-2.5 rounded-md">
              <span
                className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-accent-bright/15 text-sm font-bold text-accent-bright ring-1 ring-accent-bright/30"
                aria-hidden="true"
              >
                ZF
              </span>
              <span className="flex flex-col">
                <span className="text-sm font-semibold leading-tight tracking-tight text-white">
                  {appName}
                </span>
                <span className="hidden text-xs text-slate-300 sm:inline">
                  Academic &amp; Campus Operations Workspace
                </span>
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <Link
              href="/workspace"
              className="hidden rounded-md border border-white/15 bg-white/5 px-2.5 py-1 font-medium text-white hover:bg-nav-hover sm:inline-flex"
            >
              Open Workspace
            </Link>
            <span className="rounded-full bg-white/10 px-2.5 py-1 font-medium text-slate-100">
              {demoMode ? "Local Demo Mode" : "Configured Mode"}
            </span>
          </div>
        </div>
      </header>

      <div className="flex min-h-[calc(100vh-var(--zf-topbar-height))]">
        <aside
          id="desktop-sidebar"
          className="hidden w-[var(--zf-nav-width)] shrink-0 border-r border-white/10 bg-nav text-ink-inverse lg:block"
        >
          {navContent}
        </aside>

        {mobileNavOpen ? (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <button
              type="button"
              aria-label="Close navigation backdrop"
              onClick={() => setMobileNavOpen(false)}
              className="fixed inset-0 bg-slate-950/60"
            />
            <aside
              id="mobile-sidebar-drawer"
              className="relative z-50 w-72 max-w-[85vw] border-r border-white/10 bg-nav text-ink-inverse shadow-lg"
            >
              <div className="flex h-[var(--zf-topbar-height)] items-center justify-between border-b border-white/10 px-4">
                <span className="text-sm font-semibold text-white">{appName}</span>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close navigation menu"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/15 text-slate-200 hover:bg-nav-hover hover:text-white"
                >
                  ✕
                </button>
              </div>
              <div className="h-[calc(100%-var(--zf-topbar-height))] overflow-y-auto">
                {navContent}
              </div>
            </aside>
          </div>
        ) : null}

        <div className="flex min-w-0 flex-1 flex-col justify-between">
          <main id="main-content" tabIndex={-1} className="flex-1 p-4 sm:p-6 lg:p-8">
            <div className="mx-auto w-full max-w-6xl">
              <Breadcrumbs />
              {children}
            </div>
          </main>

          <footer className="border-t border-border-subtle bg-surface px-4 py-3 text-xs text-ink-muted sm:px-6 lg:px-8">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
              <span>{appName} — Route Map &amp; Navigation (CP-10)</span>
              <span>Deterministic validation &amp; human-in-the-loop planning</span>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
