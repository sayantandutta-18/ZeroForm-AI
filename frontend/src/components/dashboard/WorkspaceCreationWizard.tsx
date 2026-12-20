"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createWorkspaceAction } from "@/app/workspace/actions";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  FormSummaryAlert,
  Input,
  Textarea,
} from "@/components/ui";
import { WORKFLOW_MODULES } from "@/features";
import { validateFormValues, validateSingleField, type FieldErrors } from "@/lib/form-validation";
import { WORKSPACE_INPUT_MODES, type WorkspaceInputMode } from "@/lib/workspace-creation";
import { createWorkspaceRequestSchema, SCHEMA_LIMITS } from "@/schemas";
import type { WorkflowKind } from "@/types";

interface WorkspaceCreationWizardProps {
  initialWorkflow?: WorkflowKind;
}

const STEP_LABELS = ["1. Select Workflow", "2. Workspace Details", "3. Input Method"] as const;

const FIELD_LABELS: Record<string, string> = {
  workflowKind: "Workflow Type",
  title: "Workspace Name",
  description: "Planning Notes",
};

export function WorkspaceCreationWizard({
  initialWorkflow = "course-planner",
}: WorkspaceCreationWizardProps) {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [workflowKind, setWorkflowKind] = useState<WorkflowKind>(initialWorkflow);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [inputMode, setInputMode] = useState<WorkspaceInputMode>("sample");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [isPending, startTransition] = useTransition();

  const selectedWorkflow =
    WORKFLOW_MODULES.find((item) => item.id === workflowKind) ?? WORKFLOW_MODULES[0];

  function buildCandidatePayload() {
    return {
      workflowKind,
      title,
      description: description.trim() !== "" ? description.trim() : undefined,
      loadDemoSeed: inputMode === "sample",
    };
  }

  function handleTitleBlur() {
    const err = validateSingleField(createWorkspaceRequestSchema, buildCandidatePayload(), "title");
    setFieldErrors((prev) => {
      const next = { ...prev };
      if (err) {
        next.title = err;
      } else {
        delete next.title;
      }
      return next;
    });
  }

  function handleNextFromStep2() {
    const outcome = validateFormValues(createWorkspaceRequestSchema, buildCandidatePayload());
    if (!outcome.valid) {
      setFormError(outcome.formError);
      setFieldErrors(outcome.fieldErrors);
      return;
    }
    setFormError(undefined);
    setFieldErrors({});
    setStep(3);
  }

  function handleCreate() {
    const outcome = validateFormValues(createWorkspaceRequestSchema, buildCandidatePayload());
    if (!outcome.valid) {
      setFormError(outcome.formError);
      setFieldErrors(outcome.fieldErrors);
      setStep(2);
      return;
    }

    setFormError(undefined);
    setFieldErrors({});

    startTransition(async () => {
      const result = await createWorkspaceAction({
        workflowKind,
        title,
        description,
        inputMode,
      });

      if (!result.ok) {
        setFormError(result.formError);
        setFieldErrors(result.fieldErrors);
        setStep(2);
        return;
      }

      router.push(result.redirectHref);
    });
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-border-subtle bg-surface p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-accent">
              CP-15 Guided Creation
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              Create Planning Workspace
            </h1>
            <p className="mt-1.5 text-sm text-ink-secondary">
              Choose a workflow, name your draft, and pick how you want to load initial records.
            </p>
          </div>
          <Link
            href="/workspace"
            className="inline-flex h-9 items-center justify-center rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-semibold text-ink hover:bg-surface-muted"
          >
            Cancel &amp; Back to Dashboard
          </Link>
        </div>

        <ol
          aria-label="Creation steps"
          className="mt-5 grid gap-2 border-t border-border-subtle pt-4 sm:grid-cols-3"
        >
          {STEP_LABELS.map((label, index) => {
            const stepNum = (index + 1) as 1 | 2 | 3;
            const isActive = step === stepNum;
            const isDone = step > stepNum;
            return (
              <li
                key={label}
                aria-current={isActive ? "step" : undefined}
                className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-semibold ${
                  isActive
                    ? "border-accent bg-accent-soft text-accent"
                    : isDone
                      ? "border-[var(--zf-success-border)] bg-success-bg text-success"
                      : "border-border-subtle bg-canvas text-ink-muted"
                }`}
              >
                <span>{label}</span>
                <span>{isDone ? "Done" : isActive ? "Active" : "Pending"}</span>
              </li>
            );
          })}
        </ol>
      </section>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>{STEP_LABELS[step - 1]}</CardTitle>
            {selectedWorkflow ? (
              <Badge variant="accent">{selectedWorkflow.shortTitle}</Badge>
            ) : null}
          </div>
          <CardDescription>
            {step === 1
              ? "Select which institutional planning module this workspace belongs to."
              : step === 2
                ? "Provide a clear name so collaborators can identify this draft."
                : "Choose whether to start with synthetic sample data, CSV/document import, or manual entry."}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          <FormSummaryAlert
            formError={formError}
            fieldErrors={fieldErrors}
            fieldLabels={FIELD_LABELS}
          />

          {step === 1 ? (
            <fieldset className="space-y-3">
              <legend className="sr-only">Workflow Type</legend>
              <div className="grid gap-3 md:grid-cols-2">
                {WORKFLOW_MODULES.map((wf) => {
                  const selected = workflowKind === wf.id;
                  return (
                    <label
                      key={wf.id}
                      className={`flex cursor-pointer flex-col justify-between rounded-xl border p-4 transition-colors ${
                        selected
                          ? "border-accent bg-accent-soft/50 ring-1 ring-accent"
                          : "border-border-subtle bg-canvas hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-sm font-semibold text-ink">{wf.title}</span>
                          <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                            {wf.summary}
                          </p>
                        </div>
                        <input
                          type="radio"
                          name="workflowKind"
                          value={wf.id}
                          checked={selected}
                          onChange={() => setWorkflowKind(wf.id)}
                          className="mt-1 h-4 w-4 accent-accent"
                        />
                      </div>
                      <p className="mt-3 border-t border-border-subtle pt-2 text-[11px] text-ink-muted">
                        Output: {wf.outputsSummary}
                      </p>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ) : null}

          {step === 2 ? (
            <div className="space-y-4">
              <Input
                label="Workspace Name"
                required
                placeholder={`e.g. Fall 2026 ${selectedWorkflow?.shortTitle ?? "Plan"}`}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={handleTitleBlur}
                error={fieldErrors.title}
                hint={`Required (${SCHEMA_LIMITS.titleMin}–${SCHEMA_LIMITS.titleMax} characters)`}
              />

              <Textarea
                label="Planning Notes"
                placeholder="Optional academic term, department scope, or special constraints..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                error={fieldErrors.description}
                hint={`Optional (${description.length}/${SCHEMA_LIMITS.descriptionMax} characters)`}
              />
            </div>
          ) : null}

          {step === 3 ? (
            <fieldset className="space-y-3">
              <legend className="sr-only">Starting Input Method</legend>
              <div className="grid gap-3 md:grid-cols-3">
                {WORKSPACE_INPUT_MODES.map((mode) => {
                  const selected = inputMode === mode.id;
                  return (
                    <label
                      key={mode.id}
                      className={`flex cursor-pointer flex-col justify-between rounded-xl border p-4 transition-colors ${
                        selected
                          ? "border-accent bg-accent-soft/50 ring-1 ring-accent"
                          : "border-border-subtle bg-canvas hover:border-slate-300"
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant={mode.id === "sample" ? "info" : "neutral"}>
                            {mode.badge}
                          </Badge>
                          <input
                            type="radio"
                            name="inputMode"
                            value={mode.id}
                            checked={selected}
                            onChange={() => setInputMode(mode.id)}
                            className="h-4 w-4 accent-accent"
                          />
                        </div>
                        <p className="mt-2.5 text-sm font-semibold text-ink">{mode.title}</p>
                        <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                          {mode.description}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>

              <div className="rounded-lg border border-border-subtle bg-surface-muted p-3.5 text-xs text-ink-secondary">
                <p className="font-semibold text-ink">Ready to Create:</p>
                <p className="mt-1">
                  Workflow: <strong className="text-ink">{selectedWorkflow?.title}</strong> • Name:{" "}
                  <strong className="text-ink">{title}</strong> • Input:{" "}
                  <strong className="text-ink">{inputMode}</strong>
                </p>
              </div>
            </fieldset>
          ) : null}
        </CardContent>

        <CardFooter className="justify-between">
          <div>
            {step > 1 ? (
              <Button
                variant="outline"
                disabled={isPending}
                onClick={() => setStep((prev) => (prev === 3 ? 2 : 1))}
              >
                Back
              </Button>
            ) : (
              <Link
                href="/workspace"
                className="inline-flex h-10 items-center justify-center rounded-lg border border-border-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-surface-muted"
              >
                Cancel
              </Link>
            )}
          </div>

          <div className="flex items-center gap-2">
            {step === 1 ? (
              <Button variant="primary" onClick={() => setStep(2)}>
                Continue to Details
              </Button>
            ) : null}
            {step === 2 ? (
              <Button variant="primary" onClick={handleNextFromStep2}>
                Continue to Input Method
              </Button>
            ) : null}
            {step === 3 ? (
              <Button
                variant="primary"
                loading={isPending}
                loadingText="Creating Workspace..."
                onClick={handleCreate}
              >
                Create &amp; Open Workflow
              </Button>
            ) : null}
          </div>
        </CardFooter>
      </Card>
    </div>
  );
}
