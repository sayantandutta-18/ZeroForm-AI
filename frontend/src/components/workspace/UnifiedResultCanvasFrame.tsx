"use client";

import type { ReactNode } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  FormSummaryAlert,
} from "@/components/ui";

export interface ResultCanvasViewOption {
  id: string;
  label: string;
}

interface UnifiedResultCanvasFrameProps {
  ariaLabel: string;
  eyebrow: string;
  title: string;
  description: string;
  statusBadge: { label: string; variant: "success" | "warning" | "danger" | "info" | "neutral" };
  secondaryBadge?: {
    label: string;
    variant: "success" | "warning" | "danger" | "info" | "neutral";
  };
  errorMessage?: string;
  viewOptions?: readonly ResultCanvasViewOption[];
  activeView?: string;
  onViewChange?: (viewId: string) => void;
  isEmpty: boolean;
  emptyTitle: string;
  emptyDescription: string;
  canGenerate: boolean;
  generateLabel?: string;
  isGenerating?: boolean;
  onGenerate?: () => void;
  headerExtra?: ReactNode;
  children: ReactNode;
}

export function UnifiedResultCanvasFrame({
  ariaLabel,
  eyebrow,
  title,
  description,
  statusBadge,
  secondaryBadge,
  errorMessage,
  viewOptions,
  activeView,
  onViewChange,
  isEmpty,
  emptyTitle,
  emptyDescription,
  canGenerate,
  generateLabel = "Generate Now",
  isGenerating = false,
  onGenerate,
  headerExtra,
  children,
}: UnifiedResultCanvasFrameProps) {
  return (
    <Card aria-label={ariaLabel} className="min-w-0">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              {eyebrow}
            </p>
            <CardTitle className="mt-1">{title}</CardTitle>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
            {secondaryBadge ? (
              <Badge variant={secondaryBadge.variant}>{secondaryBadge.label}</Badge>
            ) : null}
          </div>
        </div>
        <CardDescription>{description}</CardDescription>

        {viewOptions && viewOptions.length > 0 && onViewChange && !isEmpty ? (
          <div className="mt-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Result view mode">
            {viewOptions.map((opt) => {
              const selected = activeView === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => onViewChange(opt.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    selected
                      ? "bg-accent text-white shadow-sm"
                      : "border border-border-subtle bg-surface-muted text-ink-secondary hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        ) : null}
      </CardHeader>

      <CardContent className="space-y-4">
        {errorMessage ? <FormSummaryAlert formError={errorMessage} /> : null}
        {headerExtra}

        {isEmpty ? (
          <div className="rounded-lg border border-dashed border-border-strong bg-canvas p-5 text-sm">
            <p className="font-semibold text-ink">{emptyTitle}</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{emptyDescription}</p>
            {canGenerate && onGenerate ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                className="mt-3"
                loading={isGenerating}
                onClick={onGenerate}
              >
                {generateLabel}
              </Button>
            ) : null}
          </div>
        ) : (
          children
        )}
      </CardContent>
    </Card>
  );
}
