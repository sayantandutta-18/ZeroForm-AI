import type { HTMLAttributes, ReactNode } from "react";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  elevation?: "flat" | "sm" | "md";
  children: ReactNode;
}

const ELEVATION_CLASSES = {
  flat: "",
  sm: "shadow-sm",
  md: "shadow-md",
} as const;

export function Card({ elevation = "sm", className = "", children, ...rest }: CardProps) {
  return (
    <div
      className={`rounded-xl border border-border-subtle bg-surface ${ELEVATION_CLASSES[elevation]} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className = "",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return <div className={`border-b border-border-subtle px-5 py-4 ${className}`}>{children}</div>;
}

export function CardTitle({
  className = "",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return <h3 className={`text-base font-semibold text-ink ${className}`}>{children}</h3>;
}

export function CardDescription({
  className = "",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return <p className={`mt-1 text-sm text-ink-secondary ${className}`}>{children}</p>;
}

export function CardContent({
  className = "",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return <div className={`px-5 py-4 ${className}`}>{children}</div>;
}

export function CardFooter({
  className = "",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`flex flex-wrap items-center justify-end gap-2 border-t border-border-subtle bg-surface-muted/50 px-5 py-3 ${className}`}
    >
      {children}
    </div>
  );
}
