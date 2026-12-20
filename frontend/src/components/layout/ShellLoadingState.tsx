export function ShellLoadingState({
  label = "Loading ZeroForm AI workspace...",
}: {
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="space-y-6 rounded-xl border border-border-subtle bg-surface p-6 shadow-sm"
    >
      <div className="flex items-center gap-3">
        <span
          className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-accent border-t-transparent"
          aria-hidden="true"
        />
        <p className="text-sm font-medium text-ink">{label}</p>
      </div>

      <div className="space-y-3" aria-hidden="true">
        <div className="h-5 w-48 rounded-md bg-surface-muted" />
        <div className="h-4 w-full max-w-xl rounded-md bg-surface-muted" />
        <div className="grid gap-4 pt-2 sm:grid-cols-2 lg:grid-cols-4">
          <div className="h-20 rounded-lg bg-surface-muted" />
          <div className="h-20 rounded-lg bg-surface-muted" />
          <div className="h-20 rounded-lg bg-surface-muted" />
          <div className="h-20 rounded-lg bg-surface-muted" />
        </div>
      </div>
    </div>
  );
}
