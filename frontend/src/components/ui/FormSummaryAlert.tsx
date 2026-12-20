import type { FieldErrors } from "@/lib/form-validation";

export interface FormSummaryAlertProps {
  formError?: string;
  fieldErrors?: FieldErrors;
  fieldLabels?: Record<string, string>;
  successMessage?: string;
}

export function FormSummaryAlert({
  formError,
  fieldErrors = {},
  fieldLabels = {},
  successMessage,
}: FormSummaryAlertProps) {
  const entries = Object.entries(fieldErrors);

  if (formError || entries.length > 0) {
    return (
      <div
        role="alert"
        className="rounded-lg border border-[var(--zf-danger-border)] bg-danger-bg p-3.5 text-sm text-danger"
      >
        <p className="font-semibold">{formError ?? "Please review the highlighted fields."}</p>
        {entries.length > 0 ? (
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs">
            {entries.map(([field, message]) => (
              <li key={field}>
                <span className="font-semibold">{fieldLabels[field] ?? field}:</span> {message}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  }

  if (successMessage) {
    return (
      <div
        role="status"
        className="rounded-lg border border-[var(--zf-success-border)] bg-success-bg p-3.5 text-sm font-medium text-success"
      >
        {successMessage}
      </div>
    );
  }

  return null;
}
