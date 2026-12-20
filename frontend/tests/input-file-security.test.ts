import assert from "node:assert/strict";
import test from "node:test";
import { SCHEMA_LIMITS } from "../src/schemas/index.ts";
import { LocalDemoPersistenceAdapter, type AccessPrincipal } from "../src/server/adapters/index.ts";
import {
  createWorkspaceExportHandlers,
  createWorkspaceExtractionHandlers,
  createWorkspaceGenerationHandlers,
  createWorkspaceImportHandlers,
  createWorkspacesCollectionHandlers,
} from "../src/server/http/index.ts";

const DEMO_PRINCIPAL: AccessPrincipal = {
  isAuthenticated: false,
  isDemoMode: true,
};

const VALID_PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const VALID_JPG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

async function createDemoCourseWorkspace(adapter: LocalDemoPersistenceAdapter, loadSeed = false) {
  const workspaces = createWorkspacesCollectionHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const res = await workspaces.POST(
    new Request("http://localhost/api/v1/workspaces", {
      method: "POST",
      body: JSON.stringify({
        workflowKind: "course-planner",
        title: "Security Test Workspace",
        loadDemoSeed: loadSeed,
      }),
    })
  );
  assert.equal(res.status, 201);
  return (await res.json()).data.workspace as { id: string; currentVersion: number };
}

test("CP-74 rejects spoofed Content-Length, unbounded streams, invalid UTF-8, and unsafe CSV uploads", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const ws = await createDemoCourseWorkspace(adapter);
  const imports = createWorkspaceImportHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });

  // 1. Streaming request without Content-Length that exceeds byte budget aborts early with 413
  let chunksProduced = 0;
  const oversizedStream = new ReadableStream<Uint8Array>({
    pull(controller) {
      chunksProduced += 1;
      if (chunksProduced > 100) {
        controller.close();
        return;
      }
      controller.enqueue(new Uint8Array(64 * 1024).fill(0x61));
    },
  });
  const streamRes = await imports.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/imports`, {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": "128" },
      body: oversizedStream,
      duplex: "half",
    } as RequestInit),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(streamRes.status, 413);
  assert.ok(
    chunksProduced < 60,
    `Stream should abort immediately once over limit, read ${chunksProduced}`
  );

  // 2. Valid charset parameter in MIME is accepted (text/csv; charset=utf-8)
  const validCharsetRes = await imports.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/imports`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: ws.currentVersion,
        fileName: "courses-clean.csv",
        mimeType: "text/csv; charset=utf-8",
        content: "code,title,credits\nCS101,Operating Systems,4",
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(validCharsetRes.status, 201);
  const nextVersion = (await validCharsetRes.json()).data.workspaceVersion as number;

  // 3. Adversarial filenames (traversal, control chars, active extensions) rejected cleanly
  const badFileNames = [
    { fileName: "../../etc/passwd.csv", expectedStatus: 422 },
    { fileName: "nested/../folder.csv", expectedStatus: 422 },
    { fileName: "..\\..\\windows.csv", expectedStatus: 422 },
    { fileName: "bad\u0000null.csv", expectedStatus: 422 },
    { fileName: "<script>alert(1)</script>.csv", expectedStatus: 422 },
    { fileName: "payload.html", expectedStatus: 415 },
    { fileName: "vector.svg", expectedStatus: 415 },
    { fileName: "macro.exe", expectedStatus: 415 },
  ];
  for (const item of badFileNames) {
    const res = await imports.POST(
      new Request(`http://localhost/api/v1/workspaces/${ws.id}/imports`, {
        method: "POST",
        body: JSON.stringify({
          expectedVersion: nextVersion,
          fileName: item.fileName,
          mimeType: "text/csv",
          content: "code,title,credits\nCS102,Networks,3",
        }),
      }),
      { params: Promise.resolve({ workspaceId: ws.id }) }
    );
    assert.equal(
      res.status,
      item.expectedStatus,
      `Expected ${item.expectedStatus} for filename "${item.fileName}", got ${res.status}`
    );
  }

  // 4. Invalid UTF-8 binary payload disguised as multipart .csv -> rejected 415
  const invalidUtf8Form = new FormData();
  invalidUtf8Form.set("expectedVersion", String(nextVersion));
  invalidUtf8Form.set(
    "file",
    new File([new Uint8Array([0xff, 0xfe, 0x80, 0x81])], "corrupt.csv", { type: "text/csv" })
  );
  const utf8Res = await imports.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/imports`, {
      method: "POST",
      body: invalidUtf8Form,
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(utf8Res.status, 415);

  // 5. Fuzz malformed & dangerous CSV content payloads -> rejected safely with 413 / 415 / 422
  const fuzzCsvPayloads: Array<{ label: string; content: string; status: number }> = [
    {
      label: "excessive newline bomb",
      content: `code,title,credits\n${"\n".repeat(SCHEMA_LIMITS.maxImportRows * 2 + 200)}CS1,T,3`,
      status: 422,
    },
    {
      label: "over 50 columns without trailing comma",
      content: `${Array.from({ length: 51 }, (_, i) => `c${i}`).join(",")}\n1,2,3`,
      status: 422,
    },
    {
      label: "cell exceeds 1000 chars",
      content: `code,title,credits\nCS1,${"X".repeat(1005)},3`,
      status: 422,
    },
    {
      label: "mid-cell quote injection",
      content: 'code,title,credits\nCS1,Bad"Title,3',
      status: 422,
    },
    {
      label: "C0 control characters",
      content: "code,title,credits\nCS1,Bad\u0007Bell,3",
      status: 422,
    },
    {
      label: "embedded script tag",
      content: "code,title,credits\nCS1,<script>alert(1)</script>,3",
      status: 422,
    },
    {
      label: "javascript URI",
      content: "code,title,credits\nCS1,javascript:alert(1),3",
      status: 422,
    },
    {
      label: "spreadsheet DDE formula",
      content: "code,title,credits\nCS1,=cmd|'/C calc'!A0,3",
      status: 422,
    },
    {
      label: "spreadsheet @SUM formula",
      content: "code,title,credits\nCS1,@SUM(1+1)*cmd,3",
      status: 422,
    },
    {
      label: "null byte binary content",
      content: "code,title,credits\nCS1,Hello\u0000World,3",
      status: 415,
    },
  ];

  for (const fuzz of fuzzCsvPayloads) {
    const res = await imports.POST(
      new Request(`http://localhost/api/v1/workspaces/${ws.id}/imports`, {
        method: "POST",
        body: JSON.stringify({
          expectedVersion: nextVersion,
          fileName: "fuzz.csv",
          mimeType: "text/csv",
          content: fuzz.content,
        }),
      }),
      { params: Promise.resolve({ workspaceId: ws.id }) }
    );
    assert.equal(res.status, fuzz.status, `Fuzz case "${fuzz.label}" returned ${res.status}`);
  }
});

test("CP-74 rejects malformed base64, polyglot documents, active PDF directives, and unsafe streams", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const ws = await createDemoCourseWorkspace(adapter);
  const extractions = createWorkspaceExtractionHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });

  // 1. Invalid base64 rejected cleanly (422) instead of silent Buffer truncation
  const badBase64Res = await extractions.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/extractions`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: ws.currentVersion,
        fileName: "scan.png",
        mimeType: "image/png",
        base64Content: "not!valid*base64==",
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(badBase64Res.status, 422);

  // 2. Polyglot / active content PDFs and images rejected
  const polyglotInputs = [
    {
      label: "PDF with embedded /JavaScript action",
      fileName: "evil.pdf",
      mimeType: "application/pdf",
      bytes: Buffer.from(
        "%PDF-1.7\n1 0 obj\n<< /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>\nendobj\n"
      ),
      expectedStatus: 422,
    },
    {
      label: "PDF with /Launch directive",
      fileName: "launch.pdf",
      mimeType: "application/pdf",
      bytes: Buffer.from("%PDF-1.7\n1 0 obj\n<< /Launch (cmd.exe) >>\nendobj\n"),
      expectedStatus: 422,
    },
    {
      label: "SVG disguised as PNG",
      fileName: "avatar.png",
      mimeType: "image/png",
      bytes: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      expectedStatus: 422,
    },
    {
      label: "PNG magic + HTML polyglot payload",
      fileName: "polyglot.png",
      mimeType: "image/png",
      bytes: Buffer.concat([VALID_PNG_BYTES, Buffer.from("<script>alert(1)</script>")]),
      expectedStatus: 422,
    },
    {
      label: "JPEG bytes uploaded with .png extension",
      fileName: "mismatch.png",
      mimeType: "image/png",
      bytes: VALID_JPG_BYTES,
      expectedStatus: 422,
    },
    {
      label: "PE executable masquerading as JPEG",
      fileName: "malware.jpg",
      mimeType: "image/jpeg",
      bytes: Buffer.from("MZ\x90\x00\x03\x00\x00\x00"),
      expectedStatus: 422,
    },
    {
      label: "Path traversal PDF filename",
      fileName: "../secret.pdf",
      mimeType: "application/pdf",
      bytes: Buffer.from("%PDF-1.7\n"),
      expectedStatus: 422,
    },
    {
      label: "Disallowed SVG extension and MIME",
      fileName: "diagram.svg",
      mimeType: "image/svg+xml",
      bytes: Buffer.from("<svg></svg>"),
      expectedStatus: 415,
    },
  ];

  for (const item of polyglotInputs) {
    const res = await extractions.POST(
      new Request(`http://localhost/api/v1/workspaces/${ws.id}/extractions`, {
        method: "POST",
        body: JSON.stringify({
          expectedVersion: ws.currentVersion,
          fileName: item.fileName,
          mimeType: item.mimeType,
          base64Content: item.bytes.toString("base64"),
        }),
      }),
      { params: Promise.resolve({ workspaceId: ws.id }) }
    );
    assert.equal(
      res.status,
      item.expectedStatus,
      `Document fuzz "${item.label}" expected ${item.expectedStatus}, got ${res.status}`
    );
  }

  // 3. Valid JPEG with valid signature succeeds safely
  const validJpgRes = await extractions.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/extractions`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: ws.currentVersion,
        fileName: "valid-room.jpg",
        mimeType: "image/jpeg",
        base64Content: VALID_JPG_BYTES.toString("base64"),
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(validJpgRes.status, 200);
});

test("CP-74 renders print HTML with strict CSP and escapes script/formula payloads in exports", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const workspaces = createWorkspacesCollectionHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const createRes = await workspaces.POST(
    new Request("http://localhost/api/v1/workspaces", {
      method: "POST",
      body: JSON.stringify({
        workflowKind: "course-planner",
        title: '<script>alert("xss")</script> =CMD()',
        loadDemoSeed: true,
      }),
    })
  );
  assert.equal(createRes.status, 201);
  const ws = (await createRes.json()).data.workspace as { id: string; currentVersion: number };

  const generator = createWorkspaceGenerationHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const genRes = await generator.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/generate`, {
      method: "POST",
      body: JSON.stringify({ expectedVersion: ws.currentVersion }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(genRes.status, 200);
  const nextVersion = (await genRes.json()).data.workspaceVersion as number;

  const exportsHandler = createWorkspaceExportHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const htmlRes = await exportsHandler.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/exports`, {
      method: "POST",
      body: JSON.stringify({ expectedVersion: nextVersion, format: "print" }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(htmlRes.status, 200);
  const htmlContent = ((await htmlRes.json()).data.content as string) ?? "";
  assert.ok(htmlContent.includes('http-equiv="Content-Security-Policy"'));
  assert.ok(!htmlContent.includes("<script>alert"));
  assert.ok(htmlContent.includes("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;"));
});
