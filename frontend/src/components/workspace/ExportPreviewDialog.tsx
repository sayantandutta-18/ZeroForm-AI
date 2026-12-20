"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Badge, Button, Dialog, FormSummaryAlert } from "@/components/ui";
import { buildWorkspaceExportDownloadUrl } from "@/lib/cbcs-client";
import {
  fetchExportPreviewApi,
  formatExportMetadataDate,
  parseCsvPreview,
  type ExportFormatKind,
  type ExportPreviewArtifact,
} from "@/lib/export-preview";

interface ExportPreviewDialogProps {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  workspaceTitle: string;
  workflowTitle: string;
  currentVersion: number;
  generatedAt?: string | null;
  hasUnsavedEdits?: boolean;
}

export function ExportPreviewDialog({
  open,
  onClose,
  workspaceId,
  workspaceTitle,
  workflowTitle,
  currentVersion,
  generatedAt,
  hasUnsavedEdits = false,
}: ExportPreviewDialogProps) {
  const [format, setFormat] = useState<ExportFormatKind>("csv");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [artifact, setArtifact] = useState<ExportPreviewArtifact | null>(null);

  const loadPreview = useCallback(
    async (targetFormat: ExportFormatKind) => {
      setLoading(true);
      setError(null);
      const res = await fetchExportPreviewApi(workspaceId, currentVersion, targetFormat);
      setLoading(false);
      if (!res.ok) {
        setArtifact(null);
        setError(res.message);
        return;
      }
      setArtifact(res.artifact);
    },
    [workspaceId, currentVersion]
  );

  useEffect(() => {
    if (open) {
      void loadPreview(format);
    }
  }, [open, format, loadPreview]);

  const parsedCsv = useMemo(() => {
    if (!artifact || artifact.format !== "csv") {
      return null;
    }
    return parseCsvPreview(artifact.content, 25);
  }, [artifact]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Export & Print Preview"
      description={`${workspaceTitle} · ${workflowTitle} · Version v${currentVersion}`}
    >
      <div className="space-y-4">
        <div className="grid gap-2 rounded-lg border border-border-subtle bg-canvas p-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              Workspace Version
            </p>
            <p className="mt-0.5 font-semibold text-ink">v{currentVersion}</p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              Export Date
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-ink">
              {formatExportMetadataDate(generatedAt)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              Artifact File
            </p>
            <p className="mt-0.5 truncate font-mono text-[11px] text-ink">
              {artifact?.fileName ?? `${workflowTitle.toLowerCase()}-v${currentVersion}.${format}`}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              Rows / Checksum
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-ink">
              {artifact
                ? `${artifact.rowCount} rows · ${artifact.checksumSha256.slice(0, 10)}`
                : "—"}
            </p>
          </div>
        </div>

        {hasUnsavedEdits ? (
          <div
            role="status"
            className="rounded-lg border border-[var(--zf-warning-border)] bg-warning-bg p-3 text-xs text-warning"
          >
            <p className="font-semibold">Unsaved canvas edits detected</p>
            <p className="mt-0.5">
              Server exports reflect the last saved version (v{currentVersion}). Print current page
              or save a draft before exporting if needed.
            </p>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Export preview format">
            {(
              [
                { id: "csv", label: "CSV Columns & Table" },
                { id: "ics", label: "ICS Calendar" },
                { id: "print", label: "Print Sheet HTML" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={format === tab.id}
                onClick={() => setFormat(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  format === tab.id
                    ? "bg-accent text-white shadow-sm"
                    : "border border-border-subtle bg-surface-muted text-ink-secondary hover:text-ink"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                onClose();
                if (typeof window !== "undefined") {
                  setTimeout(() => window.print(), 100);
                }
              }}
            >
              Print Page
            </Button>
            <a
              href={buildWorkspaceExportDownloadUrl(workspaceId, currentVersion, format)}
              target={format === "print" ? "_blank" : undefined}
              rel={format === "print" ? "noreferrer" : undefined}
              className="inline-flex h-8 items-center justify-center rounded-lg bg-accent px-3 text-xs font-semibold text-white hover:bg-accent-hover"
            >
              Download {format.toUpperCase()}
            </a>
          </div>
        </div>

        {loading ? (
          <div className="space-y-2 rounded-lg border border-border-subtle bg-canvas p-4">
            <div className="h-4 w-48 animate-pulse rounded bg-surface-muted" />
            <div className="h-24 w-full animate-pulse rounded bg-surface-muted" />
          </div>
        ) : error ? (
          <FormSummaryAlert formError={error} />
        ) : artifact ? (
          artifact.format === "csv" && parsedCsv ? (
            <div className="space-y-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                  Workflow CSV Columns ({parsedCsv.headers.length})
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {parsedCsv.headers.map((header) => (
                    <Badge key={header} variant="neutral">
                      {header}
                    </Badge>
                  ))}
                </div>
              </div>

              <div className="max-h-72 overflow-auto rounded-lg border border-border-subtle">
                <table className="min-w-full divide-y divide-border-subtle text-left text-xs">
                  <thead className="sticky top-0 bg-surface-muted text-ink-secondary">
                    <tr>
                      {parsedCsv.headers.map((header) => (
                        <th key={header} className="whitespace-nowrap px-2.5 py-2 font-semibold">
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle bg-surface">
                    {parsedCsv.rows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={Math.max(parsedCsv.headers.length, 1)}
                          className="px-3 py-4 text-center text-ink-muted"
                        >
                          No data rows in this export.
                        </td>
                      </tr>
                    ) : (
                      parsedCsv.rows.map((row, rowIdx) => (
                        <tr key={rowIdx}>
                          {parsedCsv.headers.map((_, colIdx) => (
                            <td key={colIdx} className="whitespace-nowrap px-2.5 py-1.5 text-ink">
                              {row[colIdx] ?? ""}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {parsedCsv.truncated ? (
                <p className="text-[11px] text-ink-muted">
                  Showing first 25 of {parsedCsv.totalRows} CSV rows. Download CSV for the complete
                  file.
                </p>
              ) : null}
            </div>
          ) : artifact.format === "print" ? (
            <div className="overflow-hidden rounded-lg border border-border-subtle bg-white">
              <iframe
                title="Printable schedule preview"
                srcDoc={artifact.content}
                className="h-80 w-full border-0"
              />
            </div>
          ) : (
            <pre className="max-h-80 overflow-auto rounded-lg border border-border-subtle bg-canvas p-3 font-mono text-[11px] text-ink">
              {artifact.content}
            </pre>
          )
        ) : null}
      </div>
    </Dialog>
  );
}

interface WorkspaceExportBarProps {
  workspaceId: string;
  workspaceTitle: string;
  workflowTitle: string;
  currentVersion: number;
  hasSchedule: boolean;
  generatedAt?: string | null;
  hasUnsavedEdits?: boolean;
}

export function WorkspaceExportBar({
  workspaceId,
  workspaceTitle,
  workflowTitle,
  currentVersion,
  hasSchedule,
  generatedAt,
  hasUnsavedEdits = false,
}: WorkspaceExportBarProps) {
  const [previewOpen, setPreviewOpen] = useState(false);

  if (!hasSchedule) {
    return <Badge variant="neutral">Generate plan to enable export</Badge>;
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="secondary" onClick={() => setPreviewOpen(true)}>
          Export Preview
        </Button>
        <a
          href={buildWorkspaceExportDownloadUrl(workspaceId, currentVersion, "csv")}
          className="inline-flex h-8 items-center justify-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-muted"
        >
          Export CSV
        </a>
        <a
          href={buildWorkspaceExportDownloadUrl(workspaceId, currentVersion, "ics")}
          className="inline-flex h-8 items-center justify-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-muted"
        >
          Export ICS
        </a>
        <a
          href={buildWorkspaceExportDownloadUrl(workspaceId, currentVersion, "print")}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-8 items-center justify-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-muted"
        >
          Print View
        </a>
      </div>

      <ExportPreviewDialog
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        workspaceId={workspaceId}
        workspaceTitle={workspaceTitle}
        workflowTitle={workflowTitle}
        currentVersion={currentVersion}
        generatedAt={generatedAt}
        hasUnsavedEdits={hasUnsavedEdits}
      />
    </>
  );
}
