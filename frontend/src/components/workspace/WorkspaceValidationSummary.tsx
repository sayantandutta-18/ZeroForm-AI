import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui";
import type { ValidationSummaryModel } from "@/lib/workspace-layout";
import type { ValidationFinding, WorkflowModuleDescriptor } from "@/types";

interface WorkspaceValidationSummaryProps {
  workflow: WorkflowModuleDescriptor;
  summary: ValidationSummaryModel;
}

function getSeverityBadge(severity: ValidationFinding["severity"]): "danger" | "warning" | "info" {
  if (severity === "error") {
    return "danger";
  }
  if (severity === "warning") {
    return "warning";
  }
  return "info";
}

function getValidationBadge(status: ValidationSummaryModel["status"]): {
  label: string;
  variant: "success" | "danger" | "info" | "warning";
} {
  if (status === "valid") {
    return { label: "Verified Pass", variant: "success" };
  }
  if (status === "issues") {
    return { label: "Violations Found", variant: "danger" };
  }
  if (status === "ready") {
    return { label: "Ready to Validate", variant: "info" };
  }
  return { label: "Needs Input", variant: "warning" };
}

export function WorkspaceValidationSummary({ workflow, summary }: WorkspaceValidationSummaryProps) {
  const statusBadge = getValidationBadge(summary.status);

  return (
    <Card aria-label="Workspace validation summary">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Validation Summary
            </p>
            <CardTitle className="mt-1">{summary.headline}</CardTitle>
          </div>
          <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
        </div>
        <CardDescription>
          {summary.validatorVersion
            ? `Deterministic validator ${summary.validatorVersion} · Checked ${summary.validatedAtLabel}`
            : `Pre-generation & constraint verification checklist for ${workflow.shortTitle}.`}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <ul className="grid gap-2.5 sm:grid-cols-3">
          {summary.readinessChecks.map((check) => (
            <li
              key={check.id}
              className="rounded-lg border border-border-subtle bg-surface-muted p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">{check.label}</span>
                <Badge variant={check.passed ? "success" : "neutral"}>
                  {check.passed ? "Ready" : "Pending"}
                </Badge>
              </div>
              <p className="mt-1.5 text-xs text-ink-secondary">{check.detail}</p>
            </li>
          ))}
        </ul>

        {summary.findings.length > 0 ? (
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Validation Findings ({summary.findings.length})
            </h3>
            <ul className="space-y-2">
              {summary.findings.map((finding) => (
                <li
                  key={finding.id}
                  className="rounded-lg border border-border-subtle bg-canvas p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-ink">{finding.message}</span>
                    <div className="flex items-center gap-1.5">
                      <Badge variant={getSeverityBadge(finding.severity)}>
                        {finding.severity.toUpperCase()}
                      </Badge>
                      <span className="font-mono text-[11px] text-ink-muted">
                        {finding.ruleCode}
                      </span>
                    </div>
                  </div>
                  <p className="mt-1 text-ink-secondary">{finding.explanation}</p>
                  {finding.suggestedAction ? (
                    <p className="mt-1 font-medium text-accent">
                      Suggested fix: {finding.suggestedAction}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
