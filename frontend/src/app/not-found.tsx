import Link from "next/link";

export default function NotFoundPage() {
  return (
    <section
      aria-labelledby="not-found-heading"
      className="rounded-xl border border-border-subtle bg-surface p-6 shadow-sm sm:p-8"
    >
      <span className="inline-flex items-center rounded-full border border-[var(--zf-warning-border)] bg-warning-bg px-2.5 py-0.5 text-xs font-semibold text-warning">
        404 — Route Not Found
      </span>
      <h1 id="not-found-heading" className="mt-3 text-2xl font-bold tracking-tight text-ink">
        This page could not be found
      </h1>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-secondary">
        The requested URL does not match an active ZeroForm AI route. Use the workspace navigation
        or return to the overview page.
      </p>
      <div className="mt-5">
        <Link
          href="/"
          className="inline-flex items-center justify-center rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-accent-hover"
        >
          Back to Overview
        </Link>
      </div>
    </section>
  );
}
