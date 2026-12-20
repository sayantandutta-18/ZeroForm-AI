import type { ReactNode } from "react";
import { BADGE_VARIANT_CLASSES, type BadgeVariant } from "./variants";

export interface BadgeProps {
  variant?: BadgeVariant;
  withDot?: boolean;
  className?: string;
  children: ReactNode;
}

export function Badge({
  variant = "neutral",
  withDot = true,
  className = "",
  children,
}: BadgeProps) {
  const styles = BADGE_VARIANT_CLASSES[variant];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles.container} ${className}`}
    >
      {withDot ? (
        <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${styles.dot}`} />
      ) : null}
      <span>{children}</span>
    </span>
  );
}
