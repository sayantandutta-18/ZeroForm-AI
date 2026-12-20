# CSV import template and mapping UI (CP-41)

## Route

- `/workspace/imports` renders the workflow CSV template, header mapping, preview and correction UI.
- Optional query parameters:
  - `workflow=<workflowKind>` preselects a workflow template.
  - `workspaceId=<uuid>` locks the workflow to the persisted workspace and enables committing the mapped rows.

## Behaviour

- Templates are generated for all four workflows from the field metadata in
  `frontend/src/lib/csv-mapping.ts`. Each template includes canonical headers and synthetic sample rows.
- Required fields are derived from the merged Zod row schemas in `frontend/src/schemas` (a field is
  required when its schema property rejects `undefined` and the CSV adapter provides no explicit
  default). The schemas are also used to validate every mapped preview row.
- Header auto-mapping uses normalized aliases, and manual mapping is kept 1:1: assigning a source
  column that is already mapped to another field unmaps the previous field instead of silently
  reading the same column twice.
- Preview detects missing required mappings, duplicate primary keys (case-insensitive), invalid
  values, and row width mismatches before import. Users can edit cells or remove rows inline.
- Final import reuses the CP-34 endpoint `POST /api/v1/workspaces/{workspaceId}/imports` with the
  canonical JSON payload (`expectedVersion`, `fileName`, `mimeType: "text/csv"`, `content`). The
  client serializes the corrected, mapped rows into canonical workflow headers before posting.

## Boundary with CP-42

The browser-side tokenizer in `frontend/src/lib/csv-mapping.ts` is a preview adapter only. It is not
the authoritative CP-42 backend parser/normalizer; the server import service remains the source of
truth for persisted records, row errors, checksums and provenance.

## Optional backend follow-up (Laptop 2)

The CP-34 import endpoint currently accepts only canonical CSV content. If Laptop 2 wants the
server to own column mapping and preserve original source headers/corrections in provenance, extend
the import request contract with an optional `columnMapping` payload, for example:

```json
{
  "expectedVersion": 1,
  "fileName": "raw.csv",
  "mimeType": "text/csv",
  "content": "Original CSV text...",
  "workflowKind": "course-planner",
  "columnMapping": {
    "code": "Course Code",
    "title": "Course Name",
    "credits": "Credit Hours"
  }
}
```

No server change is required for CP-41 to function; the UI already canonicalizes mapped rows.
