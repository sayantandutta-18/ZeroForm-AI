"use client";

import { useRouter } from "next/navigation";
import { startTransition, useEffect } from "react";

interface RouteErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function AppError({ error, reset }: RouteErrorProps) {
  const router = useRouter();

  useEffect(() => {
    console.error("ZeroForm route error boundary triggered", {
      digest: error.digest ?? "none",
    });
  }, [error.digest]);

  function handleRetry() {
    startTransition(() => {
      router.refresh();
      reset();
    });
  }

  function handleReturnToOverview() {
    startTransition(() => {
      router.push("/");
      router.refresh();
      reset();
    });
  }

  return (
    <section
      role="alert"
      aria-labelledby="route-error-heading"
      className="rounded-xl border border-[var(--zf-danger-border)] bg-surface p-6 shadow-sm"
    >
      <span className="inline-flex items-center rounded-full border border-[var(--zf-danger-border)] bg-danger-bg px-2.5 py-0.5 text-xs font-semibold text-danger">
        Unexpected Error
      </span>
      <h1 id="route-error-heading" className="mt-3 text-xl font-bold text-ink sm:text-2xl">
        Unable to load this workspace view
      </h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-secondary">
        A safe recovery boundary caught an application error. Your saved inputs were not discarded.
        Retry loading this route or return to the overview page.
      </p>
      {error.digest ? (
        <p className="mt-2 font-mono text-xs text-ink-muted">Reference ID: {error.digest}</p>
      ) : null}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleRetry}
          className="inline-flex items-center justify-center rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-accent-hover"
        >
          Try again
        </button>
        <button
          type="button"
          onClick={handleReturnToOverview}
          className="inline-flex items-center justify-center rounded-lg border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted"
        >
          Return to Overview
        </button>
      </div>
    </section>
  );
}
