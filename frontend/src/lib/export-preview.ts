import type { WorkflowKind } from "@/types";

interface ExportApiEnvelope<T> {
  data: T | null;
  error: { message?: string } | null;
}

export type ExportFormatKind = "csv" | "ics" | "print";

export interface ExportPreviewArtifact {
  workspaceId: string;
  versionNumber: number;
  workflowKind: WorkflowKind;
  format: ExportFormatKind;
  fileName: string;
  mimeType: string;
  rowCount: number;
  checksumSha256: string;
  content: string;
}

export interface ParsedCsvPreview {
  headers: string[];
  rows: string[][];
  totalRows: number;
  truncated: boolean;
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells;
}

export function parseCsvPreview(csvContent: string, maxRows = 50): ParsedCsvPreview {
  const normalized = csvContent.replace(/\r\n/g, "\n").trim();
  if (!normalized) {
    return { headers: [], rows: [], totalRows: 0, truncated: false };
  }
  const lines = normalized.split("\n");
  const headers = parseCsvLine(lines[0] ?? "");
  const dataLines = lines.slice(1).filter((line) => line.length > 0);
  const totalRows = dataLines.length;
  const rows = dataLines.slice(0, maxRows).map(parseCsvLine);
  return {
    headers,
    rows,
    totalRows,
    truncated: totalRows > maxRows,
  };
}

export function formatExportMetadataDate(iso?: string | null): string {
  if (!iso) {
    return new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return parsed.toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

export async function fetchExportPreviewApi(
  workspaceId: string,
  expectedVersion: number,
  format: ExportFormatKind
): Promise<{ ok: true; artifact: ExportPreviewArtifact } | { ok: false; message: string }> {
  try {
    const url = `/api/v1/workspaces/${workspaceId}/exports?format=${format}&expectedVersion=${expectedVersion}`;
    const response = await fetch(url, { method: "GET" });
    const body = (await response.json()) as ExportApiEnvelope<ExportPreviewArtifact>;
    if (!response.ok || !body.data || body.error) {
      return {
        ok: false,
        message: body.error?.message ?? `Export preview failed (${response.status}).`,
      };
    }
    return { ok: true, artifact: body.data };
  } catch {
    return {
      ok: false,
      message: "Network error while loading export preview.",
    };
  }
}
