import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui";
import type { ConstraintSummaryModel } from "@/lib/workspace-layout";
import type { ConstraintRule, WorkflowModuleDescriptor } from "@/types";

interface WorkspaceConstraintPanelProps {
  workflow: WorkflowModuleDescriptor;
  summary: ConstraintSummaryModel;
}

function getConfirmationBadgeVariant(
  status: ConstraintRule["confirmationStatus"]
): "success" | "warning" | "danger" {
  if (status === "confirmed") {
    return "success";
  }
  if (status === "rejected") {
    return "danger";
  }
  return "warning";
}

function formatRuleSubtitle(rule: ConstraintRule): string {
  if (rule.sourceText) {
    return rule.sourceText;
  }
  const paramKeys = Object.keys(rule.parameters);
  if (paramKeys.length === 0) {
    return `Category: ${rule.category} · Source: ${rule.sourceType}`;
  }
  return `Category: ${rule.category} · Parameters: ${paramKeys.join(", ")}`;
}

export function WorkspaceConstraintPanel({ workflow, summary }: WorkspaceConstraintPanelProps) {
  const orderedRules = [...summary.hardRules, ...summary.softRules];

  return (
    <Card aria-label="Workspace constraint panel">
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Constraint Panel
            </p>
            <CardTitle className="mt-1">Hard & Soft Rules</CardTitle>
          </div>
          <Badge variant={summary.totalCount > 0 ? "info" : "neutral"}>
            {summary.confirmedCount}/{summary.totalCount} Confirmed
          </Badge>
        </div>
        <CardDescription>
          Explicit rule governance for {workflow.shortTitle}: {summary.hardRules.length} hard
          bounds, {summary.softRules.length} soft preferences.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {orderedRules.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border-strong bg-surface-muted/60 p-4 text-xs leading-relaxed text-ink-secondary">
            <p className="font-semibold text-ink">No Constraints Attached Yet</p>
            <p className="mt-1">
              Blank {workflow.shortTitle} drafts start with 0 rules. Add or confirm hard constraints
              before generating a schedule, or open the synthetic sample to inspect starter rules.
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {orderedRules.map((rule) => (
              <li
                key={rule.id}
                className="rounded-lg border border-border-subtle bg-canvas p-3 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-ink">{rule.label}</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant={rule.severity === "hard" ? "accent" : "neutral"}>
                      {rule.severity === "hard" ? "Hard" : `Soft (${rule.weight ?? 1})`}
                    </Badge>
                    <Badge variant={getConfirmationBadgeVariant(rule.confirmationStatus)}>
                      {rule.confirmationStatus.replace("_", " ")}
                    </Badge>
                  </div>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                  {formatRuleSubtitle(rule)}
                </p>
                <p className="mt-1.5 font-mono text-[11px] text-ink-muted">
                  {rule.code} · {rule.isEnabled ? "Enabled" : "Disabled"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
