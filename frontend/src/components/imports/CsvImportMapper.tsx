"use client";

import Link from "next/link";
import { useMemo, useState, type ChangeEvent } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  FormSummaryAlert,
  Select,
  Textarea,
  ToastContainer,
  useToast,
} from "@/components/ui";
import { WORKFLOW_MODULES } from "@/features";
import {
  applyColumnMapping,
  autoMapHeaders,
  buildMappedRowValues,
  evaluateMappedPreview,
  generateCsvTemplate,
  parseCsvText,
  serializeMappedCsv,
  WORKFLOW_CSV_SPECS,
} from "@/lib/csv-mapping";
import { SCHEMA_LIMITS } from "@/schemas";
import type { WorkflowKind } from "@/types";

interface TargetWorkspaceInfo {
  id: string;
  title: string;
  workflowKind: WorkflowKind;
  currentVersion: number;
}

interface CsvImportMapperProps {
  initialWorkflow: WorkflowKind;
  targetWorkspace?: TargetWorkspaceInfo | null;
  loadError?: string;
}

const ALTERNATE_HEADER_SAMPLES: Record<WorkflowKind, string> = {
  "course-planner": [
    "Course Code,Course Name,Credit Hours,Dept,Type,Students",
    "CS101,Programming Fundamentals,4,CSE,CORE,65",
    "CS101,Programming Fundamentals Duplicate,4,CSE,CORE,65",
    "CS205,Algorithms Lab,28,CSE,LAB,30",
  ].join("\n"),
  "student-arrangement": [
    "Roll No,Student Name,Batch,Dept,Skills",
    "STU-01,Student Alpha,BTech-2026,CSE,typescript|react",
    "STU-01,Student Alpha Copy,BTech-2026,CSE,typescript",
    "STU-02,,BTech-2026,ECE,python",
  ].join("\n"),
  "exam-seating": [
    "Hall Ticket,Subject Code,Candidate Name,Batch,Accessible",
    "EX-101,CS201,Candidate One,CSE-A,false",
    "EX-101,CS201,Candidate One Dup,CSE-A,false",
    "EX-102,,Candidate Two,ECE-B,maybe",
  ].join("\n"),
  "teacher-schedule": [
    "Instructor ID,Faculty Name,Dept,Min Hours,Max Hours",
    "FAC-101,Instructor One,CSE,6,16",
    "FAC-101,Instructor One Dup,CSE,6,16",
    "FAC-102,,ECE,4,14",
  ].join("\n"),
};

function triggerCsvDownload(fileName: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function CsvImportMapper({
  initialWorkflow,
  targetWorkspace,
  loadError,
}: CsvImportMapperProps) {
  const [workflowKind, setWorkflowKind] = useState<WorkflowKind>(
    targetWorkspace?.workflowKind ?? initialWorkflow
  );
  const [fileName, setFileName] = useState<string>("uploaded-dataset.csv");
  const [rawCsv, setRawCsv] = useState<string>("");
  const [sourceHeaders, setSourceHeaders] = useState<string[]>([]);
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});
  const [rowRecords, setRowRecords] = useState<Record<string, string>[]>([]);
  const [parseError, setParseError] = useState<string | undefined>(undefined);
  const [commitState, setCommitState] = useState<"idle" | "submitting" | "success" | "error">(
    "idle"
  );
  const [commitMessage, setCommitMessage] = useState<string | undefined>(undefined);
  const [workspaceVersion, setWorkspaceVersion] = useState<number>(
    targetWorkspace?.currentVersion ?? 1
  );

  const { toasts, pushToast, dismissToast } = useToast();
  const spec = WORKFLOW_CSV_SPECS[workflowKind];

  function notify(title: string, variant: "info" | "success" | "danger" | "warning" = "info") {
    pushToast({ title, variant });
  }

  const preview = useMemo(
    () => evaluateMappedPreview(workflowKind, rowRecords, columnMapping),
    [workflowKind, rowRecords, columnMapping]
  );

  function loadCsvContent(nextContent: string, nextFileName: string, nextWorkflow = workflowKind) {
    setRawCsv(nextContent);
    setFileName(nextFileName);
    setCommitState("idle");
    setCommitMessage(undefined);

    if (!nextContent.trim()) {
      setSourceHeaders([]);
      setColumnMapping({});
      setRowRecords([]);
      setParseError(undefined);
      return;
    }

    const parsed = parseCsvText(nextContent);
    if (parsed.parseError) {
      setSourceHeaders([...parsed.headers]);
      setColumnMapping({});
      setRowRecords([]);
      setParseError(parsed.parseError);
      return;
    }

    const autoMapped = autoMapHeaders(nextWorkflow, parsed.headers);
    const records = buildMappedRowValues(nextWorkflow, parsed.headers, parsed.rows, autoMapped);
    setSourceHeaders([...parsed.headers]);
    setColumnMapping(autoMapped);
    setRowRecords(records);
    setParseError(undefined);
  }

  function handleWorkflowChange(nextWorkflow: WorkflowKind) {
    setWorkflowKind(nextWorkflow);
    if (rawCsv.trim()) {
      loadCsvContent(rawCsv, fileName, nextWorkflow);
    } else {
      setSourceHeaders([]);
      setColumnMapping({});
      setRowRecords([]);
      setParseError(undefined);
    }
  }

  async function handleFileUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    if (file.size > SCHEMA_LIMITS.maxCsvBytes) {
      notify(
        `"${file.name}" exceeds the ${SCHEMA_LIMITS.maxCsvBytes} byte CSV limit and was not loaded.`,
        "danger"
      );
      return;
    }
    const text = await file.text();
    loadCsvContent(text, file.name);
    notify(`Loaded ${file.name} for column mapping.`, "info");
  }

  function handleMappingChange(fieldKey: string, nextSourceHeader: string) {
    const nextMapping = applyColumnMapping(workflowKind, columnMapping, fieldKey, nextSourceHeader);
    setColumnMapping(nextMapping);
    setCommitState("idle");
    setCommitMessage(undefined);
    const parsed = parseCsvText(rawCsv);
    if (!parsed.parseError) {
      setRowRecords(buildMappedRowValues(workflowKind, parsed.headers, parsed.rows, nextMapping));
    }
  }

  function handleCellEdit(rowIndex: number, fieldKey: string, value: string) {
    setRowRecords((prev) =>
      prev.map((row, idx) => (idx === rowIndex ? { ...row, [fieldKey]: value } : row))
    );
    setCommitState("idle");
  }

  function handleRemoveRow(rowIndex: number) {
    setRowRecords((prev) => prev.filter((_, idx) => idx !== rowIndex));
    setCommitState("idle");
    notify("Removed row from import preview.", "info");
  }

  function handleDownloadTemplate() {
    const template = generateCsvTemplate(workflowKind);
    triggerCsvDownload(template.fileName, template.content);
    notify(`Downloaded ${template.fileName}`, "success");
  }

  function handleDownloadMappedCsv() {
    const canonicalCsv = serializeMappedCsv(workflowKind, preview.rows);
    const outName = `mapped-${spec.fileName}`;
    triggerCsvDownload(outName, canonicalCsv);
    notify(`Exported mapped CSV (${outName})`, "success");
  }

  async function handleCommitImport() {
    if (!targetWorkspace || !preview.isReadyToImport) {
      return;
    }

    setCommitState("submitting");
    setCommitMessage(undefined);

    try {
      const canonicalCsv = serializeMappedCsv(workflowKind, preview.rows);
      const response = await fetch(`/api/v1/workspaces/${targetWorkspace.id}/imports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedVersion: workspaceVersion,
          fileName: fileName.toLowerCase().endsWith(".csv") ? fileName : `${fileName}.csv`,
          mimeType: "text/csv",
          content: canonicalCsv,
        }),
      });

      const body = (await response.json()) as {
        data?: {
          workspaceVersion?: number;
          records?: unknown[];
          rowErrors?: Array<{ message: string }>;
        };
        error?: { message?: string };
      };

      if (!response.ok || !body.data || body.error) {
        setCommitState("error");
        const message = body.error?.message ?? `Import failed with status ${response.status}.`;
        setCommitMessage(message);
        notify(message, "danger");
        return;
      }

      if (body.data?.workspaceVersion) {
        setWorkspaceVersion(body.data.workspaceVersion);
      }
      const importedCount = body.data?.records?.length ?? preview.rows.length;
      const serverRowErrorCount = body.data?.rowErrors?.length ?? 0;

      if (serverRowErrorCount > 0) {
        setCommitState("error");
        const firstErr = body.data?.rowErrors?.[0]?.message ?? "Server returned row errors.";
        setCommitMessage(firstErr);
        notify(firstErr, "danger");
        return;
      }

      setCommitState("success");
      const okMsg = `Committed ${importedCount} validated ${spec.entityLabel.toLowerCase()} row(s) to "${targetWorkspace.title}".`;
      setCommitMessage(okMsg);
      notify(okMsg, "success");
    } catch {
      setCommitState("error");
      const errMsg = "Network error while committing CSV import. Retry when ready.";
      setCommitMessage(errMsg);
      notify(errMsg, "danger");
    }
  }

  const headerOptions = [
    { value: "", label: "— Unmapped —" },
    ...sourceHeaders.map((header) => ({ value: header, label: header })),
  ];

  function optionsForField(fieldKey: string) {
    const usedByOtherFields = new Set(
      Object.entries(columnMapping)
        .filter(([key, value]) => key !== fieldKey && Boolean(value))
        .map(([, value]) => value)
    );
    return headerOptions.map((option) => ({
      ...option,
      disabled: option.value !== "" && usedByOtherFields.has(option.value),
    }));
  }

  return (
    <div className="space-y-6">
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      <header className="rounded-xl border border-border-subtle bg-surface p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-accent">
                Phase 05 · CSV Import & Mapping
              </span>
              <Badge variant="info">{spec.entityLabel}</Badge>
              {targetWorkspace ? (
                <Badge variant="success">
                  Workspace: {targetWorkspace.title} (v{workspaceVersion})
                </Badge>
              ) : (
                <Badge variant="neutral">Standalone Mapper Mode</Badge>
              )}
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              CSV Template, Header Mapping & Pre-Import Check
            </h1>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-secondary">
              Download canonical workflow templates, map unfamiliar CSV column headers to required
              schema fields, and fix duplicate keys or row validation errors before committing.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={handleDownloadTemplate}>
              Download CSV Template
            </Button>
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

        {loadError ? (
          <div className="mt-4">
            <FormSummaryAlert formError={loadError} />
          </div>
        ) : null}
      </header>

      <Card aria-label="CSV template and upload source">
        <CardHeader>
          <CardTitle>1. Select Workflow & Load CSV</CardTitle>
          <CardDescription>
            Upload a .csv file, paste raw CSV text, or load an unfamiliar-header sample to test
            mapping and duplicate resolution.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Target Workflow"
              value={workflowKind}
              disabled={Boolean(targetWorkspace)}
              onChange={(event) => handleWorkflowChange(event.target.value as WorkflowKind)}
              options={WORKFLOW_MODULES.map((item) => ({ value: item.id, label: item.title }))}
              hint={
                targetWorkspace
                  ? "Locked to the selected persisted workspace."
                  : "Templates and required fields update automatically per workflow."
              }
            />

            <div className="space-y-1.5">
              <label
                htmlFor="csv-file-upload"
                className="block text-sm font-medium text-ink-secondary"
              >
                Upload CSV File
              </label>
              <input
                id="csv-file-upload"
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileUpload}
                className="block w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink file:mr-3 file:rounded-md file:border-0 file:bg-accent-soft file:px-3 file:py-1 file:text-xs file:font-semibold file:text-accent hover:file:bg-accent/20"
              />
              <p className="text-xs text-ink-muted">
                UTF-8 CSV up to {SCHEMA_LIMITS.maxImportRows} rows.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                loadCsvContent(
                  ALTERNATE_HEADER_SAMPLES[workflowKind],
                  `unfamiliar-${spec.fileName}`
                );
                notify(
                  "Loaded sample with unfamiliar headers, duplicate key, and row error.",
                  "info"
                );
              }}
            >
              Load Alternate-Header Sample
            </Button>
            {rawCsv ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => loadCsvContent("", "uploaded-dataset.csv")}
              >
                Clear CSV
              </Button>
            ) : null}
          </div>

          <Textarea
            label="Raw CSV Content"
            rows={5}
            value={rawCsv}
            placeholder={`Paste CSV rows here or click "Load Alternate-Header Sample"...`}
            onChange={(event) => loadCsvContent(event.target.value, fileName)}
          />

          {parseError ? <FormSummaryAlert formError={parseError} /> : null}
        </CardContent>
      </Card>

      {sourceHeaders.length > 0 && !parseError ? (
        <>
          <Card aria-label="Column mapping">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>2. Map CSV Headers to Required Schema Fields</CardTitle>
                  <CardDescription>
                    Detected {sourceHeaders.length} source column(s) in {fileName}. Required fields
                    must be mapped before import.
                  </CardDescription>
                </div>
                <Badge variant={preview.missingRequiredFields.length === 0 ? "success" : "danger"}>
                  {preview.missingRequiredFields.length === 0
                    ? "All Required Fields Mapped"
                    : `${preview.missingRequiredFields.length} Required Missing`}
                </Badge>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {spec.fields.map((field) => {
                  const mapped = columnMapping[field.key] ?? "";
                  const missingError =
                    field.required && !mapped ? `${field.label} mapping is required.` : undefined;

                  return (
                    <div
                      key={field.key}
                      className="rounded-lg border border-border-subtle bg-canvas p-3.5"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-ink">
                          {field.label}
                          {field.required ? " *" : ""}
                        </span>
                        <Badge
                          variant={field.required ? (mapped ? "success" : "danger") : "neutral"}
                        >
                          {field.required ? "Required" : "Optional"}
                        </Badge>
                      </div>
                      <Select
                        label="Source CSV Column"
                        aria-label={`Source CSV column for ${field.label}`}
                        required={field.required}
                        value={mapped}
                        error={missingError}
                        options={optionsForField(field.key)}
                        onChange={(event) => handleMappingChange(field.key, event.target.value)}
                      />
                      <p className="mt-1.5 text-xs text-ink-muted">
                        {field.description}
                        {field.defaultValue !== undefined
                          ? ` Defaults to "${field.defaultValue || "(blank)"}" when omitted.`
                          : ""}
                      </p>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          <Card aria-label="Import preview and correction">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>3. Preview, Duplicate Detection & Inline Correction</CardTitle>
                  <CardDescription>
                    Fix validation errors or duplicate {spec.primaryKeyField} entries directly in
                    the grid before importing.
                  </CardDescription>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant="success">{preview.validCount} Valid</Badge>
                  <Badge variant={preview.errorCount > 0 ? "danger" : "neutral"}>
                    {preview.errorCount} Errors
                  </Badge>
                  <Badge variant={preview.duplicateCount > 0 ? "warning" : "neutral"}>
                    {preview.duplicateCount} Duplicates
                  </Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-ink-muted">
                Preview checks run in your browser using the shared Zod workflow schemas. The final
                import is re-validated by the server import API after canonical CSV serialization.
              </p>
              {preview.rows.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border-strong bg-surface-muted/60 p-4 text-sm text-ink-secondary">
                  All preview rows were removed. Load another CSV or add rows above to continue.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-border-subtle">
                  <table className="min-w-full border-collapse text-left text-xs">
                    <thead className="border-b border-border-subtle bg-surface-muted text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
                      <tr>
                        <th className="px-3 py-2.5">Row</th>
                        <th className="px-3 py-2.5">Status</th>
                        {spec.fields.map((field) => (
                          <th key={field.key} className="px-3 py-2.5">
                            {field.label}
                          </th>
                        ))}
                        <th className="px-3 py-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle bg-surface">
                      {preview.rows.map((row) => {
                        const rowErrors = Object.values(row.errors);
                        const hasIssue =
                          row.isDuplicate ||
                          row.structuralError !== undefined ||
                          rowErrors.length > 0;
                        return (
                          <tr
                            key={row.rowIndex}
                            className={hasIssue ? "bg-danger-bg/30" : undefined}
                          >
                            <td className="px-3 py-2.5 font-mono text-ink-muted">
                              #{row.rowNumber}
                            </td>
                            <td className="px-3 py-2.5">
                              {row.isDuplicate ? (
                                <Badge variant="warning">Duplicate</Badge>
                              ) : rowErrors.length > 0 || row.structuralError ? (
                                <Badge variant="danger">Invalid</Badge>
                              ) : (
                                <Badge variant="success">Valid</Badge>
                              )}
                              {row.duplicateReason ? (
                                <p className="mt-1 text-[11px] text-warning">
                                  {row.duplicateReason}
                                </p>
                              ) : null}
                              {row.structuralError ? (
                                <p role="alert" className="mt-1 text-[11px] text-danger">
                                  {row.structuralError}
                                </p>
                              ) : null}
                            </td>
                            {spec.fields.map((field) => {
                              const cellErr = row.errors[field.key];
                              return (
                                <td key={field.key} className="min-w-[140px] px-3 py-2 align-top">
                                  <input
                                    type="text"
                                    aria-label={`Row ${row.rowNumber} ${field.label}`}
                                    aria-invalid={Boolean(cellErr) || undefined}
                                    value={row.values[field.key] ?? ""}
                                    onChange={(event) =>
                                      handleCellEdit(row.rowIndex, field.key, event.target.value)
                                    }
                                    className={`h-8 w-full rounded-md border bg-surface px-2.5 text-xs text-ink focus:outline-none focus:ring-2 ${
                                      cellErr
                                        ? "border-danger focus:ring-danger/30"
                                        : "border-border-strong focus:border-accent focus:ring-accent/20"
                                    }`}
                                  />
                                  {cellErr ? (
                                    <p role="alert" className="mt-1 text-[11px] text-danger">
                                      {cellErr}
                                    </p>
                                  ) : null}
                                </td>
                              );
                            })}
                            <td className="px-3 py-2.5 text-right">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => handleRemoveRow(row.rowIndex)}
                              >
                                Remove
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {commitState === "error" && commitMessage ? (
                <FormSummaryAlert formError={commitMessage} />
              ) : null}
              {commitState === "success" && commitMessage ? (
                <FormSummaryAlert successMessage={commitMessage} />
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-4">
                <p className="text-xs text-ink-secondary">
                  {preview.isReadyToImport
                    ? `All ${preview.validCount} row(s) pass schema and uniqueness checks.`
                    : "Resolve missing mappings, duplicates, and row validation errors before committing."}
                </p>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={preview.rows.length === 0}
                    onClick={handleDownloadMappedCsv}
                  >
                    Export Mapped CSV
                  </Button>

                  {targetWorkspace ? (
                    <Button
                      type="button"
                      variant="primary"
                      loading={commitState === "submitting"}
                      disabled={!preview.isReadyToImport || commitState === "success"}
                      onClick={handleCommitImport}
                    >
                      {commitState === "success"
                        ? `Committed (v${workspaceVersion})`
                        : commitState === "error"
                          ? "Retry Commit Import"
                          : "Commit Import to Draft"}
                    </Button>
                  ) : (
                    <Link
                      href={`/workspace/new?workflow=${workflowKind}`}
                      className="inline-flex h-10 items-center justify-center rounded-lg bg-accent px-4 text-sm font-semibold text-white shadow-sm hover:bg-accent-hover"
                    >
                      Create Workspace to Commit
                    </Link>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card aria-label="Empty CSV preview">
          <CardContent className="py-8 text-center">
            <p className="text-sm font-semibold text-ink">
              {parseError ? "CSV Preview Unavailable" : "No CSV Loaded Yet"}
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-ink-secondary">
              {parseError
                ? "Fix the CSV issue shown above, then load or paste a corrected file to preview column mapping."
                : `Download the ${spec.entityLabel} template above, upload your own CSV file, or click "Load Alternate-Header Sample" to preview header mapping and duplicate correction.`}
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
