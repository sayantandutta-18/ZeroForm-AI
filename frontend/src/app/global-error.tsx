"use client";

import "./globals.css";

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  return (
    <html lang="en" data-theme="institutional-light">
      <body className="min-h-screen bg-canvas p-6 text-ink antialiased">
        <main className="mx-auto flex min-h-[80vh] max-w-lg items-center justify-center">
          <section
            role="alert"
            className="w-full rounded-xl border border-[var(--zf-danger-border)] bg-surface p-6 shadow-md"
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-danger">
              Application Recovery
            </p>
            <h1 className="mt-2 text-xl font-bold text-ink">
              ZeroForm AI encountered a critical error
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
              Please retry the page. If the problem persists, verify server configuration or reload
              the application.
            </p>
            {error.digest ? (
              <p className="mt-2 font-mono text-xs text-ink-muted">Reference ID: {error.digest}</p>
            ) : null}
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => reset()}
                className="inline-flex items-center justify-center rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover"
              >
                Reload View
              </button>
            </div>
          </section>
        </main>
      </body>
    </html>
  );
}
