"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge, Button, FormSummaryAlert, Select, ToastContainer, useToast } from "@/components/ui";
import { WORKFLOW_MODULES } from "@/features";
import { createEmptyWorkflowInput, validateFullWorkflowInput } from "@/lib/manual-entry";
import type { WorkflowInputPayload, WorkflowKind } from "@/types";
import {
  CoursePlannerManualEditor,
  ExamSeatingManualEditor,
  StudentArrangementManualEditor,
  TeacherScheduleManualEditor,
} from "./WorkflowEntityEditors";

interface TargetWorkspaceInfo {
  id: string;
  title: string;
  workflowKind: WorkflowKind;
  currentVersion: number;
}

interface ManualEntryWorkspaceProps {
  initialWorkflow: WorkflowKind;
  initialPayload?: WorkflowInputPayload | null;
  targetWorkspace?: TargetWorkspaceInfo | null;
  loadError?: string;
}

export function ManualEntryWorkspace({
  initialWorkflow,
  initialPayload,
  targetWorkspace,
  loadError,
}: ManualEntryWorkspaceProps) {
  const effectiveWorkflow = targetWorkspace?.workflowKind ?? initialWorkflow;
  const [workflowKind, setWorkflowKind] = useState<WorkflowKind>(effectiveWorkflow);
  const [payload, setPayload] = useState<WorkflowInputPayload>(
    initialPayload && initialPayload.workflowKind === effectiveWorkflow
      ? initialPayload
      : createEmptyWorkflowInput(effectiveWorkflow)
  );
  const [workspaceVersion, setWorkspaceVersion] = useState<number>(
    targetWorkspace?.currentVersion ?? 1
  );
  const [validationState, setValidationState] = useState<{
    status: "idle" | "valid" | "invalid";
    message?: string;
  }>({ status: "idle" });
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveMessage, setSaveMessage] = useState<string | undefined>(undefined);

  const { toasts, pushToast, dismissToast } = useToast();

  function handleWorkflowSwitch(nextKind: WorkflowKind) {
    setWorkflowKind(nextKind);
    setPayload(createEmptyWorkflowInput(nextKind));
    setValidationState({ status: "idle" });
    setSaveState("idle");
    setSaveMessage(undefined);
  }

  function handleValidateDataset() {
    const result = validateFullWorkflowInput(payload);
    if (!result.ok) {
      const msg = result.formError ?? "Manual dataset has validation errors.";
      setValidationState({ status: "invalid", message: msg });
      pushToast({ title: msg, variant: "danger" });
      return false;
    }

    const okMsg = "All required entities and schema constraints are valid.";
    setValidationState({ status: "valid", message: okMsg });
    pushToast({ title: okMsg, variant: "success" });
    return true;
  }

  async function handleSaveToWorkspace() {
    if (!targetWorkspace) {
      return;
    }
    if (!handleValidateDataset()) {
      return;
    }

    setSaveState("saving");
    setSaveMessage(undefined);

    try {
      const response = await fetch(`/api/v1/workspaces/${targetWorkspace.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedVersion: workspaceVersion,
          reason: "manual_save",
          inputPayload: payload,
          changeSummary: `Manual data entry update for ${workflowKind}`,
        }),
      });

      const body = (await response.json()) as {
        data?: { workspace?: { currentVersion?: number; title?: string } };
        error?: { message?: string };
      };

      if (!response.ok || !body.data || body.error) {
        const errMsg = body.error?.message ?? `Save failed with status ${response.status}.`;
        setSaveState("error");
        setSaveMessage(errMsg);
        pushToast({ title: errMsg, variant: "danger" });
        return;
      }

      const nextVer = body.data.workspace?.currentVersion ?? workspaceVersion + 1;
      setWorkspaceVersion(nextVer);
      const okMsg = `Saved manual dataset to "${targetWorkspace.title}" (v${nextVer}).`;
      setSaveState("saved");
      setSaveMessage(okMsg);
      pushToast({ title: okMsg, variant: "success" });
    } catch {
      const errMsg = "Network error while saving manual dataset. Please retry.";
      setSaveState("error");
      setSaveMessage(errMsg);
      pushToast({ title: errMsg, variant: "danger" });
    }
  }

  return (
    <div className="space-y-6">
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      <header className="rounded-xl border border-border-subtle bg-surface p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-accent">
                Phase 05 · Manual Structured Entry
              </span>
              {targetWorkspace ? (
                <Badge variant="success">
                  Workspace: {targetWorkspace.title} (v{workspaceVersion})
                </Badge>
              ) : (
                <Badge variant="neutral">Standalone Builder</Badge>
              )}
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              Manual Data Entry & Entity Builder
            </h1>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-secondary">
              Create, edit, and validate every required workflow entity directly without CSV upload
              or AI extraction.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              href={
                targetWorkspace
                  ? `/workspace/${workflowKind}?workspaceId=${targetWorkspace.id}`
                  : `/workspace/${workflowKind}`
              }
              className="inline-flex h-10 items-center justify-center rounded-lg border border-border-strong bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted"
            >
              Back to Workflow
            </Link>
          </div>
        </div>

        <div className="mt-4 max-w-sm">
          <Select
            label="Workflow"
            value={workflowKind}
            disabled={Boolean(targetWorkspace)}
            onChange={(e) => handleWorkflowSwitch(e.target.value as WorkflowKind)}
            options={WORKFLOW_MODULES.map((w) => ({ value: w.id, label: w.title }))}
          />
        </div>

        {loadError ? (
          <div className="mt-4">
            <FormSummaryAlert formError={loadError} />
          </div>
        ) : null}
      </header>

      {payload.workflowKind === "course-planner" ? (
        <CoursePlannerManualEditor payload={payload} onChange={setPayload} />
      ) : null}
      {payload.workflowKind === "student-arrangement" ? (
        <StudentArrangementManualEditor payload={payload} onChange={setPayload} />
      ) : null}
      {payload.workflowKind === "exam-seating" ? (
        <ExamSeatingManualEditor payload={payload} onChange={setPayload} />
      ) : null}
      {payload.workflowKind === "teacher-schedule" ? (
        <TeacherScheduleManualEditor payload={payload} onChange={setPayload} />
      ) : null}

      <section className="space-y-4 rounded-xl border border-border-subtle bg-surface p-5 shadow-sm">
        {validationState.status === "invalid" && validationState.message ? (
          <FormSummaryAlert formError={validationState.message} />
        ) : null}
        {validationState.status === "valid" && validationState.message ? (
          <FormSummaryAlert successMessage={validationState.message} />
        ) : null}
        {saveState === "error" && saveMessage ? <FormSummaryAlert formError={saveMessage} /> : null}
        {saveState === "saved" && saveMessage ? (
          <FormSummaryAlert successMessage={saveMessage} />
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-ink-secondary">
            Validate entities against merged workflow Zod schemas before saving to your draft.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={handleValidateDataset}>
              Validate Full Dataset
            </Button>
            {targetWorkspace ? (
              <Button
                type="button"
                variant="primary"
                loading={saveState === "saving"}
                onClick={handleSaveToWorkspace}
              >
                {saveState === "error" ? "Retry Save to Draft" : "Save Manual Dataset to Draft"}
              </Button>
            ) : (
              <Link
                href={`/workspace/new?workflow=${workflowKind}`}
                className="inline-flex h-10 items-center justify-center rounded-lg bg-accent px-4 text-sm font-semibold text-white shadow-sm hover:bg-accent-hover"
              >
                Create Workspace to Save
              </Link>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
