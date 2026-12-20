import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { apiErrorResponseSchema, createApiSuccessSchema } from "../src/schemas/index.ts";
import {
  AccessControlError,
  EntityNotFoundError,
  VersionConflictError,
} from "../src/server/adapters/index.ts";
import {
  apiError,
  apiSuccess,
  handleApiError,
  parseJsonBody,
  resolveRequestId,
  resolveRequestPrincipal,
  withApiRoute,
} from "../src/server/http/index.ts";

test("CP-32 apiSuccess and resolveRequestId conform to common API envelope", async () => {
  const reqWithValidId = new Request("http://localhost/api/v1/health", {
    headers: { "x-request-id": "req-abc-123" },
  });
  assert.equal(resolveRequestId(reqWithValidId), "req-abc-123");

  const reqWithUnsafeId = new Request("http://localhost/api/v1/health", {
    headers: { "x-request-id": "bad id with spaces / <script>" },
  });
  const generatedId = resolveRequestId(reqWithUnsafeId);
  assert.notEqual(generatedId, "bad id with spaces / <script>");

  const response = apiSuccess({ ok: true }, { requestId: "req-abc-123" });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-request-id"), "req-abc-123");

  const payload = await response.json();
  const parsed = createApiSuccessSchema(z.strictObject({ ok: z.boolean() })).safeParse(payload);
  assert.equal(parsed.success, true);
});

test("CP-32 handles malformed body, validation error, unauthorized, not-found, conflict, and internal error safely", async () => {
  const schema = z.strictObject({ title: z.string().min(1) });

  // 1. Malformed JSON body -> 400 BAD_REQUEST
  const malformedHandler = withApiRoute(async ({ request, requestId }) => {
    await parseJsonBody(request, schema);
    return apiSuccess({ ok: true }, { requestId });
  });
  const malformedRes = await malformedHandler(
    new Request("http://localhost/api/v1/test", { method: "POST", body: "{not-json" })
  );
  assert.equal(malformedRes.status, 400);
  const malformedJson = await malformedRes.json();
  assert.equal(apiErrorResponseSchema.safeParse(malformedJson).success, true);
  assert.equal(malformedJson.error.code, "BAD_REQUEST");

  // 2. Unknown field / schema validation error -> 422 VALIDATION_FAILED
  const invalidRes = await malformedHandler(
    new Request("http://localhost/api/v1/test", {
      method: "POST",
      body: JSON.stringify({ title: "Ok", extraAdmin: true }),
    })
  );
  assert.equal(invalidRes.status, 422);
  const invalidJson = await invalidRes.json();
  assert.equal(invalidJson.error.code, "VALIDATION_FAILED");
  assert.equal(invalidJson.error.details.length > 0, true);

  // 3. Unauthorized -> 401 UNAUTHENTICATED
  const unauthRes = handleApiError(
    new AccessControlError("UNAUTHENTICATED", 401, "Login required."),
    "req-unauth"
  );
  assert.equal(unauthRes.status, 401);
  assert.equal((await unauthRes.json()).error.code, "UNAUTHENTICATED");

  // 4. Not-found -> 404 NOT_FOUND
  const notFoundRes = handleApiError(
    new EntityNotFoundError("Workspace", "11111111-1111-4111-8111-111111111111"),
    "req-404"
  );
  assert.equal(notFoundRes.status, 404);
  assert.equal((await notFoundRes.json()).error.code, "NOT_FOUND");

  // 5. Conflict -> 409 VERSION_CONFLICT
  const conflictRes = handleApiError(
    new VersionConflictError("11111111-1111-4111-8111-111111111111", 1, 2),
    "req-409"
  );
  assert.equal(conflictRes.status, 409);
  assert.equal((await conflictRes.json()).error.code, "VERSION_CONFLICT");

  // 6. Internal error -> 500 INTERNAL_ERROR without leaking internal secret/message
  const secretLeakAttempt = new Error("postgres://user:supersecret@db.internal:5432/prod crashed");
  const internalRes = handleApiError(secretLeakAttempt, "req-500");
  assert.equal(internalRes.status, 500);
  const internalBody = await internalRes.json();
  assert.equal(apiErrorResponseSchema.safeParse(internalBody).success, true);
  assert.equal(internalBody.error.code, "INTERNAL_ERROR");
  assert.equal(JSON.stringify(internalBody).includes("supersecret"), false);
  assert.equal(internalBody.error.requestId, "req-500");

  // Direct apiError helper
  const rateLimitRes = apiError("RATE_LIMITED", "Too many requests", { requestId: "req-429" });
  assert.equal(rateLimitRes.status, 429);
});

test("CP-32 resolveRequestPrincipal respects demoMode and fails closed otherwise", () => {
  const originalDemo = process.env.NEXT_PUBLIC_DEMO_MODE;
  const originalSecret = process.env.SESSION_SECRET;
  try {
    process.env.NEXT_PUBLIC_DEMO_MODE = "true";
    const demoPrincipal = resolveRequestPrincipal(new Request("http://localhost/api/v1/health"));
    assert.equal(demoPrincipal.isDemoMode, true);
    assert.equal(demoPrincipal.isAuthenticated, false);

    process.env.NEXT_PUBLIC_DEMO_MODE = "false";
    if (!process.env.SESSION_SECRET) {
      process.env.SESSION_SECRET = "test-only-session-secret-minimum-32-chars";
    }
    const strictPrincipal = resolveRequestPrincipal(new Request("http://localhost/api/v1/health"));
    assert.equal(strictPrincipal.isDemoMode, false);
    assert.equal(strictPrincipal.isAuthenticated, false);
  } finally {
    if (originalDemo === undefined) {
      delete process.env.NEXT_PUBLIC_DEMO_MODE;
    } else {
      process.env.NEXT_PUBLIC_DEMO_MODE = originalDemo;
    }
    if (originalSecret === undefined) {
      delete process.env.SESSION_SECRET;
    } else {
      process.env.SESSION_SECRET = originalSecret;
    }
  }
});
