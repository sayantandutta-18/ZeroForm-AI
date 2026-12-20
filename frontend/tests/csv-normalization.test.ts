import assert from "node:assert/strict";
import test from "node:test";
import { LocalDemoPersistenceAdapter, type AccessPrincipal } from "../src/server/adapters/index.ts";
import {
  createWorkspaceImportHandlers,
  createWorkspacesCollectionHandlers,
} from "../src/server/http/index.ts";
import type { WorkflowKind } from "../src/types/index.ts";

const DEMO_PRINCIPAL: AccessPrincipal = {
  isAuthenticated: false,
  isDemoMode: true,
};

async function createWorkspace(adapter: LocalDemoPersistenceAdapter, workflowKind: WorkflowKind) {
  const workspaces = createWorkspacesCollectionHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const res = await workspaces.POST(
    new Request("http://localhost/api/v1/workspaces", {
      method: "POST",
      body: JSON.stringify({ workflowKind, title: `CP-42 ${workflowKind}` }),
    })
  );
  assert.equal(res.status, 201);
  return (await res.json()).data.workspace as { id: string; currentVersion: number };
}

test("CP-42 normalizes dates, 12h/24h times, timezones, IDs, room labels, and empty placeholders while preserving raw values", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const ws = await createWorkspace(adapter, "exam-seating");
  const imports = createWorkspaceImportHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });

  const csv = [
    "Candidate Number,Course Code,Room,Seat,Exam Date,Day,Start Time,End Time,Timezone,Exclusion Reason",
    " cand 101 , cs  301 ,Room LH 101, r01 c02 ,23-Dec-2026,Wednesday,9:30 AM,12:30 PM,UTC,N/A",
    "CAND-102,ee_210,lab_301,R2 C4,2026-12-22T20:00:00Z,thu,2026-12-22T20:00:00Z,2026-12-22T23:00:00Z,Asia/Kolkata,-",
    "CAND-103,MA-102,HALL-B,R1C1,2026/12/24,Monday,0930,1:15 PM,America/New_York,tbd",
  ].join("\n");

  const res = await imports.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/imports`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: ws.currentVersion,
        fileName: "exam-roster.csv",
        mimeType: "text/csv",
        content: csv,
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );

  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.data.rowErrors.length, 0);
  assert.equal(body.data.records.length, 3);
  assert.equal(body.data.warnings.length > 0, true);

  // Row 1 checks: raw values preserved verbatim, normalized values standardized
  const r1 = body.data.records[0];
  assert.equal(r1.rawPayload["Candidate Number"], "cand 101");
  assert.equal(r1.rawPayload["Room"], "Room LH 101");
  assert.equal(r1.rawPayload["Start Time"], "9:30 AM");
  assert.equal(r1.rawPayload["Exclusion Reason"], "N/A");
  assert.equal(r1.normalizedPayload.candidate_number, "CAND-101");
  assert.equal(r1.normalizedPayload.course_code, "CS-301");
  assert.equal(r1.normalizedPayload.room, "LH-101");
  assert.equal(r1.normalizedPayload.seat, "R1C2");
  assert.equal(r1.normalizedPayload.exam_date, "2026-12-23");
  assert.equal(r1.normalizedPayload.day, "WED");
  assert.equal(r1.normalizedPayload.start_time, "09:30");
  assert.equal(r1.normalizedPayload.end_time, "12:30");
  assert.equal(r1.normalizedPayload.exclusion_reason, "");
  assert.equal(r1.sourceRef.fileName, "exam-roster.csv");
  assert.equal(r1.sourceRef.rowNumber, 2);

  // Row 2 checks: UTC instant 2026-12-22T20:00:00Z converted to Asia/Kolkata (+05:30) rolls over to 2026-12-23 01:30
  const r2 = body.data.records[1];
  assert.equal(r2.normalizedPayload.exam_date, "2026-12-23");
  assert.equal(r2.normalizedPayload.start_time, "01:30");
  assert.equal(r2.normalizedPayload.end_time, "04:30");
  assert.equal(r2.normalizedPayload.day, "THU");
  assert.equal(r2.normalizedPayload.room, "LAB-301");
  assert.equal(r2.normalizedPayload.exclusion_reason, "");

  // Row 3 checks: YYYY/MM/DD + compact 0930 + 12h PM + empty placeholder
  const r3 = body.data.records[2];
  assert.equal(r3.normalizedPayload.exam_date, "2026-12-24");
  assert.equal(r3.normalizedPayload.day, "MON");
  assert.equal(r3.normalizedPayload.start_time, "09:30");
  assert.equal(r3.normalizedPayload.end_time, "13:15");
  assert.equal(r3.normalizedPayload.exclusion_reason, "");

  // Verify traceable NormalizationWarnings contain rawValue, normalizedValue, and sourceRef
  const tzWarning = body.data.warnings.find(
    (w: { code: string; field: string }) =>
      w.code === "TIMEZONE_CONVERTED" && w.field === "start_time"
  );
  assert.equal(tzWarning?.rawValue, "2026-12-22T20:00:00Z");
  assert.equal(tzWarning?.normalizedValue, "01:30");
  assert.equal(tzWarning?.sourceRef?.rowNumber, 3);
});

test("CP-42 flags invalid dates, times, timezones, reversed ranges, weekdays, and UUIDs with visible errors", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const ws = await createWorkspace(adapter, "teacher-schedule");
  const imports = createWorkspaceImportHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });

  const invalidCsv = [
    "Faculty Code,Display Name,Faculty ID,Exam Date,Day,Start Time,End Time,Timezone",
    "fac 01,Prof. A,NOT-A-UUID,2026-02-30,Funday,25:00,13:45 PM,Mars/Olympus",
    "fac 02,Prof. B,10000000-0008-4000-8000-000000000002,23-12-2026,Fri,14:00,12:00,UTC",
  ].join("\n");

  const res = await imports.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/imports`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: ws.currentVersion,
        fileName: "bad-faculty.csv",
        mimeType: "text/csv",
        content: invalidCsv,
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );

  assert.equal(res.status, 201);
  const body = await res.json();
  const errorCodes = new Set(body.data.rowErrors.map((e: { code: string }) => e.code));
  assert.equal(errorCodes.has("INVALID_UUID"), true);
  assert.equal(errorCodes.has("INVALID_DATE"), true);
  assert.equal(errorCodes.has("INVALID_DAY_OF_WEEK"), true);
  assert.equal(errorCodes.has("INVALID_TIME_FORMAT"), true);
  assert.equal(errorCodes.has("INVALID_TIMEZONE"), true);
  assert.equal(errorCodes.has("INVALID_TIME_RANGE"), true);

  // Invalid rows are marked rejected for explicit user review and preserve rawPayload
  assert.equal(body.data.records[0].reviewStatus, "rejected");
  assert.equal(body.data.records[0].rawPayload["Exam Date"], "2026-02-30");
  assert.equal(body.data.records[1].reviewStatus, "rejected");
  assert.equal(body.data.records[1].normalizedPayload.exam_date, "2026-12-23");
});
