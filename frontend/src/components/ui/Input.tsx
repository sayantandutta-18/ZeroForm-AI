import { useId, type InputHTMLAttributes } from "react";
import { FormFieldWrapper } from "./FormFieldWrapper";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
}

export function Input({
  label,
  hint,
  error,
  id,
  required = false,
  disabled = false,
  className = "",
  ...rest
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;

  return (
    <FormFieldWrapper
      fieldId={inputId}
      label={label}
      required={required}
      hint={hint}
      error={error}
      hintId={hintId}
      errorId={errorId}
    >
      <input
        id={inputId}
        required={required}
        aria-required={required || undefined}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={`block h-10 w-full rounded-lg border bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted transition-colors disabled:cursor-not-allowed disabled:bg-surface-muted disabled:opacity-70 ${
          error ? "border-danger text-ink" : "border-border-strong hover:border-slate-400"
        } ${className}`}
        {...rest}
      />
    </FormFieldWrapper>
  );
}
