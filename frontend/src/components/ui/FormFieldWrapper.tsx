import type { ReactNode } from "react";

export interface FormFieldWrapperProps {
  fieldId: string;
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  hintId?: string;
  errorId?: string;
  children: ReactNode;
}

export function FormFieldWrapper({
  fieldId,
  label,
  required = false,
  hint,
  error,
  hintId,
  errorId,
  children,
}: FormFieldWrapperProps) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={fieldId} className="flex items-center gap-1 text-sm font-medium text-ink">
        <span>{label}</span>
        {required ? (
          <span aria-hidden="true" className="text-danger">
            *
          </span>
        ) : null}
        {required ? <span className="sr-only">(required)</span> : null}
      </label>

      {children}

      {error ? (
        <p id={errorId} role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={hintId} className="text-xs text-ink-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
