import assert from "node:assert/strict";
import test from "node:test";
import { LocalDemoPersistenceAdapter, type AccessPrincipal } from "../src/server/adapters/index.ts";
import {
  createApiRateLimiter,
  createWorkspaceConstraintHandlers,
  createWorkspaceExtractionHandlers,
  createWorkspaceGenerationHandlers,
  createWorkspaceImportHandlers,
  createWorkspacesCollectionHandlers,
} from "../src/server/http/index.ts";
import { DEMO_INSTITUTION_ID } from "../src/server/repositories/index.ts";
import {
  ServiceError,
  createServerServices,
  executeWithSafeRetry,
  isRetryableServiceError,
  type AiInterpreterPort,
  type DocumentExtractorPort,
} from "../src/server/services/index.ts";

const DEMO_PRINCIPAL: AccessPrincipal = {
  isAuthenticated: false,
  isDemoMode: true,
};

async function createDemoWorkspace(adapter: LocalDemoPersistenceAdapter, loadDemoSeed = true) {
  const workspaces = createWorkspacesCollectionHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const res = await workspaces.POST(
    new Request("http://localhost/api/v1/workspaces", {
      method: "POST",
      body: JSON.stringify({
        workflowKind: "course-planner",
        title: "CP-40 Rate Limit Check",
        loadDemoSeed,
      }),
    })
  );
  assert.equal(res.status, 201);
  return (await res.json()).data.workspace as { id: string; currentVersion: number };
}

test("CP-40 enforces shared per-session and per-user rate limits with Retry-After and X-RateLimit headers", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const ws = await createDemoWorkspace(adapter, true);

  let fakeClock = 1_700_000_000_000;
  const rateLimiter = createApiRateLimiter({
    now: () => fakeClock,
    maxBuckets: 16,
  });

  const constraintHandlers = createWorkspaceConstraintHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
    rateLimiter,
  });
  const extractionHandlers = createWorkspaceExtractionHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
    rateLimiter,
  });

  let currentVersion = ws.currentVersion;

  // 1. Mix AI interpret + extraction calls on same session up to limit (15)
  for (let i = 0; i < 10; i += 1) {
    const res = await constraintHandlers.interpretPOST(
      new Request(`http://localhost/api/v1/workspaces/${ws.id}/constraints/interpret`, {
        method: "POST",
        headers: { "x-session-id": "sess-alpha-01" },
        body: JSON.stringify({
          expectedVersion: currentVersion,
          instruction: `Keep gap >= ${i + 1} hours.`,
        }),
      }),
      { params: Promise.resolve({ workspaceId: ws.id }) }
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("x-ratelimit-limit"), "15");
    assert.equal(res.headers.get("x-ratelimit-remaining"), String(14 - i));
    currentVersion = (await res.json()).data.workspaceVersion as number;
  }

  for (let i = 0; i < 5; i += 1) {
    const pdfBytes = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n", "utf8");
    const res = await extractionHandlers.POST(
      new Request(`http://localhost/api/v1/workspaces/${ws.id}/extractions`, {
        method: "POST",
        headers: { "x-session-id": "sess-alpha-01" },
        body: JSON.stringify({
          expectedVersion: currentVersion,
          fileName: "plan.pdf",
          mimeType: "application/pdf",
          base64Content: pdfBytes.toString("base64"),
        }),
      }),
      { params: Promise.resolve({ workspaceId: ws.id }) }
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("x-ratelimit-remaining"), String(4 - i));
    currentVersion = (await res.json()).data.workspaceVersion as number;
  }

  // 16th AI call on same session -> 429 RATE_LIMITED with Retry-After
  const blockedRes = await constraintHandlers.interpretPOST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/constraints/interpret`, {
      method: "POST",
      headers: { "x-session-id": "sess-alpha-01" },
      body: JSON.stringify({
        expectedVersion: currentVersion,
        instruction: "Max 22 credits.",
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(blockedRes.status, 429);
  assert.equal(blockedRes.headers.get("retry-after"), "60");
  assert.equal(blockedRes.headers.get("x-ratelimit-remaining"), "0");
  const blockedBody = await blockedRes.json();
  assert.equal(blockedBody.error.code, "RATE_LIMITED");

  // Different session stays unaffected
  const otherSessionRes = await constraintHandlers.interpretPOST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/constraints/interpret`, {
      method: "POST",
      headers: { "x-session-id": "sess-beta-02" },
      body: JSON.stringify({
        expectedVersion: currentVersion,
        instruction: "Max 22 credits.",
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(otherSessionRes.status, 200);
  assert.equal(otherSessionRes.headers.get("x-ratelimit-remaining"), "14");
  currentVersion = (await otherSessionRes.json()).data.workspaceVersion as number;

  // Advancing clock past 60s window restores quota cleanly
  fakeClock += 61_000;
  const recoveredRes = await constraintHandlers.interpretPOST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/constraints/interpret`, {
      method: "POST",
      headers: { "x-session-id": "sess-alpha-01" },
      body: JSON.stringify({
        expectedVersion: currentVersion,
        instruction: "Max 22 credits.",
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(recoveredRes.status, 200);
  assert.equal(recoveredRes.headers.get("x-ratelimit-remaining"), "14");

  // Bounded bucket eviction check (20 unique subjects > maxBuckets=16)
  for (let i = 0; i < 20; i += 1) {
    const decision = rateLimiter.consume(`burst-user-${i}`, "generation");
    assert.equal(decision.allowed, true);
  }
});

test("CP-40 bounds generation endpoint triggers per user and rejects oversized requests (413)", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const ws = await createDemoWorkspace(adapter, true);
  const rateLimiter = createApiRateLimiter();
  const authPrincipal: AccessPrincipal = {
    isAuthenticated: true,
    isDemoMode: false,
    userId: "00000000-0000-4000-8000-000000000002",
    institutionId: DEMO_INSTITUTION_ID,
    role: "admin",
  };

  const genHandlers = createWorkspaceGenerationHandlers({
    adapter,
    resolvePrincipal: () => authPrincipal,
    rateLimiter,
  });

  // Trigger generation 12 times (using version chaining or stale version check AFTER rate limit)
  for (let i = 0; i < 12; i += 1) {
    const res = await genHandlers.POST(
      new Request(`http://localhost/api/v1/workspaces/${ws.id}/generate`, {
        method: "POST",
        body: JSON.stringify({ expectedVersion: 999 }),
      }),
      { params: Promise.resolve({ workspaceId: ws.id }) }
    );
    assert.equal(res.status, 409);
  }

  // 13th call hits 429 BEFORE spending compute or hitting persistence
  const rateLimitedGen = await genHandlers.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/generate`, {
      method: "POST",
      body: JSON.stringify({ expectedVersion: ws.currentVersion }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(rateLimitedGen.status, 429);
  assert.equal((await rateLimitedGen.json()).error.code, "RATE_LIMITED");

  // Oversized Content-Length pre-check -> 413 FILE_TOO_LARGE
  const importHandlers = createWorkspaceImportHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const bigImportRes = await importHandlers.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/imports`, {
      method: "POST",
      headers: {
        "content-type": "multipart/form-data; boundary=---test",
        "content-length": String(25 * 1024 * 1024),
      },
      body: "placeholder",
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(bigImportRes.status, 413);
  assert.equal((await bigImportRes.json()).error.code, "FILE_TOO_LARGE");

  const extractionHandlers = createWorkspaceExtractionHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
  });
  const bigDocRes = await extractionHandlers.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/extractions`, {
      method: "POST",
      headers: {
        "content-type": "multipart/form-data; boundary=---test",
        "content-length": String(30 * 1024 * 1024),
      },
      body: "placeholder",
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(bigDocRes.status, 413);
  assert.equal((await bigDocRes.json()).error.code, "FILE_TOO_LARGE");
});

test("CP-40 enforces AI timeouts (504) and safe retry rules (never retrying 4xx conflicts or non-idempotent writes)", async () => {
  const adapter = new LocalDemoPersistenceAdapter();
  const ws = await createDemoWorkspace(adapter, true);

  const slowAi: AiInterpreterPort = {
    providerName: "slow-ai",
    async interpretInstruction() {
      await new Promise((resolve) => setTimeout(resolve, 150));
      return [];
    },
  };
  const slowExtractor: DocumentExtractorPort = {
    providerName: "slow-extractor",
    async extractDocument() {
      await new Promise((resolve) => setTimeout(resolve, 150));
      return { records: [] };
    },
  };

  const services = createServerServices({
    adapter,
    aiInterpreter: slowAi,
    documentExtractor: slowExtractor,
    aiTimeoutMs: 30,
  });

  const constraintHandlers = createWorkspaceConstraintHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
    getServices: () => services,
  });
  const interpretTimeoutRes = await constraintHandlers.interpretPOST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/constraints/interpret`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: ws.currentVersion,
        instruction: "Avoid scheduling core labs after 16:00.",
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(interpretTimeoutRes.status, 504);
  assert.equal(interpretTimeoutRes.headers.get("retry-after"), "5");
  assert.equal((await interpretTimeoutRes.json()).error.code, "SERVICE_UNAVAILABLE");

  const extractHandlers = createWorkspaceExtractionHandlers({
    adapter,
    resolvePrincipal: () => DEMO_PRINCIPAL,
    getServices: () => services,
  });
  const pdfBytes = Buffer.from("%PDF-1.7\n", "utf8");
  const extractTimeoutRes = await extractHandlers.POST(
    new Request(`http://localhost/api/v1/workspaces/${ws.id}/extractions`, {
      method: "POST",
      body: JSON.stringify({
        expectedVersion: ws.currentVersion,
        fileName: "slow.pdf",
        mimeType: "application/pdf",
        base64Content: pdfBytes.toString("base64"),
      }),
    }),
    { params: Promise.resolve({ workspaceId: ws.id }) }
  );
  assert.equal(extractTimeoutRes.status, 504);
  assert.equal((await extractTimeoutRes.json()).error.code, "SERVICE_UNAVAILABLE");

  // Safe retry policy tests
  assert.equal(isRetryableServiceError(new ServiceError("VERSION_CONFLICT", 409, "stale")), false);
  assert.equal(isRetryableServiceError(new ServiceError("VALIDATION_FAILED", 422, "bad")), false);
  assert.equal(isRetryableServiceError(new ServiceError("RATE_LIMITED", 429, "slow")), true);
  assert.equal(isRetryableServiceError(new ServiceError("SERVICE_UNAVAILABLE", 504, "to")), true);

  // Non-idempotent calls never retry
  let nonIdempotentAttempts = 0;
  await assert.rejects(
    () =>
      executeWithSafeRetry(
        async () => {
          nonIdempotentAttempts += 1;
          throw new ServiceError("SERVICE_UNAVAILABLE", 503, "transient");
        },
        { idempotent: false, maxAttempts: 3, sleep: async () => {} }
      ),
    (err: unknown) => err instanceof ServiceError && err.statusCode === 503
  );
  assert.equal(nonIdempotentAttempts, 1);

  // Idempotent call retries transient 429/503 with bounded delay and recovers
  const recordedDelays: number[] = [];
  let transientAttempts = 0;
  const recoveredValue = await executeWithSafeRetry(
    async () => {
      transientAttempts += 1;
      if (transientAttempts < 3) {
        throw new ServiceError("RATE_LIMITED", 429, "wait", undefined, { "retry-after": "1" });
      }
      return "ok";
    },
    {
      idempotent: true,
      maxAttempts: 3,
      baseDelayMs: 10,
      maxDelayMs: 250,
      sleep: async (ms) => {
        recordedDelays.push(ms);
      },
    }
  );
  assert.equal(recoveredValue, "ok");
  assert.equal(transientAttempts, 3);
  assert.deepEqual(recordedDelays, [250, 250]);

  // Deterministic 409 conflict never retries even when idempotent=true
  let conflictAttempts = 0;
  await assert.rejects(
    () =>
      executeWithSafeRetry(
        async () => {
          conflictAttempts += 1;
          throw new ServiceError("VERSION_CONFLICT", 409, "conflict");
        },
        { idempotent: true, maxAttempts: 3, sleep: async () => {} }
      ),
    (err: unknown) => err instanceof ServiceError && err.statusCode === 409
  );
  assert.equal(conflictAttempts, 1);
});
