export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";
export type BadgeVariant = "neutral" | "accent" | "success" | "warning" | "danger" | "info";
export type ToastVariant = "info" | "success" | "warning" | "danger";

export const BUTTON_VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: "bg-accent text-white shadow-sm hover:bg-accent-hover disabled:bg-accent/50",
  secondary:
    "bg-surface-muted text-ink border border-border-subtle hover:bg-slate-200 disabled:opacity-60",
  outline:
    "bg-surface text-ink border border-border-strong hover:bg-surface-muted disabled:opacity-60",
  ghost: "bg-transparent text-ink-secondary hover:bg-surface-muted hover:text-ink",
  danger: "bg-danger text-white shadow-sm hover:bg-red-800 disabled:bg-danger/50",
};

export const BUTTON_SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs rounded-md gap-1.5",
  md: "h-10 px-4 text-sm rounded-lg gap-2",
  lg: "h-11 px-5 text-sm rounded-lg gap-2",
};

export const BADGE_VARIANT_CLASSES: Record<BadgeVariant, { container: string; dot: string }> = {
  neutral: {
    container: "bg-surface-muted border-border-subtle text-ink-secondary",
    dot: "bg-ink-muted",
  },
  accent: {
    container: "bg-accent-soft border-accent/30 text-accent",
    dot: "bg-accent",
  },
  success: {
    container: "bg-success-bg border-[var(--zf-success-border)] text-success",
    dot: "bg-success",
  },
  warning: {
    container: "bg-warning-bg border-[var(--zf-warning-border)] text-warning",
    dot: "bg-warning",
  },
  danger: {
    container: "bg-danger-bg border-[var(--zf-danger-border)] text-danger",
    dot: "bg-danger",
  },
  info: {
    container: "bg-info-bg border-[var(--zf-info-border)] text-info",
    dot: "bg-info",
  },
};

export const TOAST_VARIANT_CLASSES: Record<ToastVariant, string> = {
  info: "border-[var(--zf-info-border)] bg-info-bg text-info",
  success: "border-[var(--zf-success-border)] bg-success-bg text-success",
  warning: "border-[var(--zf-warning-border)] bg-warning-bg text-warning",
  danger: "border-[var(--zf-danger-border)] bg-danger-bg text-danger",
};
