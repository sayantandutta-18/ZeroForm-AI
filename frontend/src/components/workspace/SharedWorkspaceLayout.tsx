"use client";

import Link from "next/link";
import { useState } from "react";
import { WORKFLOW_MODULES } from "@/features";
import {
  summarizeConstraints,
  summarizeResultsCanvas,
  summarizeValidation,
  summarizeWorkflowInputs,
  type WorkspacePanelFilter,
  type WorkspaceShellModel,
} from "@/lib/workspace-layout";
import { WorkspaceActionToolbar } from "./WorkspaceActionToolbar";
import { WorkspaceConstraintPanel } from "./WorkspaceConstraintPanel";
import { WorkspaceHeader } from "./WorkspaceHeader";
import { WorkspaceInputPanel } from "./WorkspaceInputPanel";
import { WorkspaceResultsCanvas } from "./WorkspaceResultsCanvas";
import { WorkspaceValidationSummary } from "./WorkspaceValidationSummary";

interface SharedWorkspaceLayoutProps {
  model: WorkspaceShellModel;
}

export function SharedWorkspaceLayout({ model }: SharedWorkspaceLayoutProps) {
  const [panelFilter, setPanelFilter] = useState<WorkspacePanelFilter>("all");

  const inputSummary = summarizeWorkflowInputs(model.workflow.id, model.inputDataset);
  const constraintSummary = summarizeConstraints(model.constraints);
  const resultsSummary = summarizeResultsCanvas(model.workflow, model.inputDataset, model.schedule);
  const validationSummary = summarizeValidation(
    model.inputDataset,
    model.constraints,
    model.validationReport
  );

  const otherWorkflows = WORKFLOW_MODULES.filter((item) => item.id !== model.workflow.id);

  const showInputs = panelFilter === "all" || panelFilter === "inputs";
  const showConstraints = panelFilter === "all" || panelFilter === "constraints";
  const showResults = panelFilter === "all" || panelFilter === "results";
  const showValidation = panelFilter === "all" || panelFilter === "validation";
  const showLeftRail = showInputs || showConstraints;
  const showRightCanvas = showResults || showValidation;

  return (
    <div className="space-y-5">
      <WorkspaceHeader
        workflow={model.workflow}
        workspace={model.workspace}
        hasInputs={inputSummary.hasData}
        loadError={model.loadError}
      />

      <WorkspaceActionToolbar
        workflow={model.workflow}
        workspaceId={
          model.workspace && !model.workspace.isSamplePreview ? model.workspace.id : undefined
        }
        hasWorkspace={Boolean(model.workspace && !model.workspace.isSamplePreview)}
        isSamplePreview={Boolean(model.workspace?.isSamplePreview)}
        hasInputs={inputSummary.hasData}
        hasSchedule={Boolean(model.schedule)}
        confirmedRuleCount={constraintSummary.confirmedCount}
        activeFilter={panelFilter}
        onFilterChange={setPanelFilter}
      />

      <div className="grid gap-5 lg:grid-cols-12">
        {showLeftRail ? (
          <div
            className={`min-w-0 space-y-5 ${showRightCanvas ? "lg:col-span-5" : "lg:col-span-12"}`}
          >
            {showInputs ? (
              <WorkspaceInputPanel workflow={model.workflow} summary={inputSummary} />
            ) : null}
            {showConstraints ? (
              <WorkspaceConstraintPanel workflow={model.workflow} summary={constraintSummary} />
            ) : null}
          </div>
        ) : null}

        {showRightCanvas ? (
          <div className={`min-w-0 space-y-5 ${showLeftRail ? "lg:col-span-7" : "lg:col-span-12"}`}>
            {showResults ? (
              <WorkspaceResultsCanvas workflow={model.workflow} summary={resultsSummary} />
            ) : null}
            {showValidation ? (
              <WorkspaceValidationSummary workflow={model.workflow} summary={validationSummary} />
            ) : null}
          </div>
        ) : null}
      </div>

      <section
        aria-labelledby="switch-workflow-heading"
        className="rounded-xl border border-border-subtle bg-surface p-5 shadow-sm"
      >
        <h2 id="switch-workflow-heading" className="text-sm font-semibold text-ink">
          Switch Workflow
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {otherWorkflows.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              className="rounded-lg border border-border-subtle bg-canvas p-3.5 transition-colors hover:border-accent hover:bg-accent-soft"
            >
              <p className="text-sm font-semibold text-ink">{item.title}</p>
              <p className="mt-1 font-mono text-xs text-ink-muted">{item.href}</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
