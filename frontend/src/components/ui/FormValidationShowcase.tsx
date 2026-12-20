"use client";

import { useState } from "react";
import { WORKFLOW_MODULES } from "@/features";
import { createWorkspaceRequestSchema, SCHEMA_LIMITS } from "@/schemas";
import type { WorkflowKind } from "@/types";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "./Card";
import { FormSummaryAlert } from "./FormSummaryAlert";
import { Input } from "./Input";
import { Select } from "./Select";
import { Textarea } from "./Textarea";
import { useZodForm } from "./useZodForm";

interface WorkspaceDraftFormValues {
  workflowKind: WorkflowKind;
  title: string;
  description?: string;
  loadDemoSeed?: boolean;
  [key: string]: unknown;
}

const INITIAL_VALUES: WorkspaceDraftFormValues = {
  workflowKind: "course-planner",
  title: "",
  description: "",
  loadDemoSeed: true,
};

const FIELD_LABELS: Record<string, string> = {
  workflowKind: "Workflow Type",
  title: "Plan Title",
  description: "Planning Notes",
};

function normalizeDraftPayload(values: WorkspaceDraftFormValues): WorkspaceDraftFormValues {
  return {
    workflowKind: values.workflowKind,
    title: values.title,
    description:
      values.description && values.description.trim() !== "" ? values.description : undefined,
    loadDemoSeed: values.loadDemoSeed,
  };
}

export function FormValidationShowcase() {
  const [validatedPayload, setValidatedPayload] = useState<string | null>(null);

  const {
    values,
    fieldErrors,
    formError,
    setFieldValue,
    handleFieldBlur,
    handleSubmit,
    resetForm,
  } = useZodForm<WorkspaceDraftFormValues>({
    schema: createWorkspaceRequestSchema,
    initialValues: INITIAL_VALUES,
    transformBeforeValidate: normalizeDraftPayload,
    onValidSubmit: (data) => {
      setValidatedPayload(JSON.stringify(data));
    },
  });

  return (
    <section aria-labelledby="form-validation-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="form-validation-heading" className="text-base font-semibold text-ink">
            Form &amp; Validation Experience (CP-12)
          </h2>
          <p className="text-xs text-ink-secondary">
            Shared field labels, required indicators, helper text, inline errors, and Zod schema
            validation preserving user input on errors.
          </p>
        </div>
        <Badge variant="info">Zod Contract Active</Badge>
      </div>

      <Card>
        <form
          noValidate
          onSubmit={(event) => {
            const ok = handleSubmit(event);
            if (!ok) {
              setValidatedPayload(null);
            }
          }}
        >
          <CardHeader>
            <CardTitle>Draft Workspace Validation Form</CardTitle>
            <CardDescription>
              Uses <code className="font-mono text-xs">createWorkspaceRequestSchema</code> (title{" "}
              {SCHEMA_LIMITS.titleMin}–{SCHEMA_LIMITS.titleMax} chars, optional description up to{" "}
              {SCHEMA_LIMITS.descriptionMax} chars).
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <FormSummaryAlert
              formError={formError}
              fieldErrors={fieldErrors}
              fieldLabels={FIELD_LABELS}
              successMessage={
                validatedPayload
                  ? `Form validated cleanly against Zod contract: ${validatedPayload}`
                  : undefined
              }
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                label="Workflow Type"
                required
                value={values.workflowKind}
                onChange={(e) => setFieldValue("workflowKind", e.target.value as WorkflowKind)}
                onBlur={() => handleFieldBlur("workflowKind")}
                error={fieldErrors.workflowKind}
                hint="Select which academic workflow this draft targets"
                options={WORKFLOW_MODULES.map((w) => ({ value: w.id, label: w.title }))}
              />

              <Input
                label="Plan Title"
                required
                placeholder="e.g. Fall 2026 CSE Timetable"
                value={values.title}
                onChange={(e) => setFieldValue("title", e.target.value)}
                onBlur={() => handleFieldBlur("title")}
                error={fieldErrors.title}
                hint={`Required (${SCHEMA_LIMITS.titleMin}–${SCHEMA_LIMITS.titleMax} characters)`}
              />
            </div>

            <Textarea
              label="Planning Notes"
              placeholder="Optional notes about constraints or room blocks..."
              value={values.description ?? ""}
              onChange={(e) => setFieldValue("description", e.target.value)}
              onBlur={() => handleFieldBlur("description")}
              error={fieldErrors.description}
              hint={`Optional (${(values.description ?? "").length}/${SCHEMA_LIMITS.descriptionMax} characters)`}
            />

            <label className="inline-flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={Boolean(values.loadDemoSeed)}
                onChange={(e) => setFieldValue("loadDemoSeed", e.target.checked)}
                className="h-4 w-4 rounded border-border-strong accent-accent"
              />
              <span>Pre-load synthetic demo seed dataset</span>
            </label>
          </CardContent>

          <CardFooter>
            <Button
              variant="outline"
              onClick={() => {
                resetForm();
                setValidatedPayload(null);
              }}
            >
              Reset Form
            </Button>
            <Button type="submit" variant="primary">
              Validate Draft Form
            </Button>
          </CardFooter>
        </form>
      </Card>
    </section>
  );
}
