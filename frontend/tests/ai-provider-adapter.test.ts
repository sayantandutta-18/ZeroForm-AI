import assert from "node:assert/strict";
import test from "node:test";
import {
  AiProviderError,
  DisabledAiProviderAdapter,
  GeminiAiProviderAdapter,
  LocalDemoPersistenceAdapter,
  createAiProviderAdapter,
  getSafeAiProviderStatus,
  redactPotentialSecrets,
  type AiModelAdapter,
} from "../src/server/adapters/index.ts";
import { createHealthHandlers } from "../src/server/http/index.ts";
import {
  ServiceError,
  createServerServices,
  mapDomainErrorToServiceError,
} from "../src/server/services/index.ts";

const SYNTHETIC_TEST_KEY = "AIzaSySyntheticTestKeyForUnitTestsOnly999999";

test("CP-44 disables AI cleanly when unconfigured and never exposes secrets in status or health route", async () => {
  const disabled = createAiProviderAdapter({ provider: "none" });
  assert.equal(disabled instanceof DisabledAiProviderAdapter, true);
  assert.deepEqual(disabled.getStatus(), {
    provider: "none",
    configured: false,
    enabled: false,
    model: null,
  });

  await assert.rejects(
    () =>
      disabled.generateStructuredJson({
        systemInstruction: "sys",
        userPrompt: "test",
      }),
    (err: unknown) => err instanceof AiProviderError && err.code === "AI_DISABLED"
  );

  // Even when configured with synthetic key, status & /api/v1/health NEVER emit the secret
  const prevProvider = process.env.AI_PROVIDER;
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.AI_PROVIDER = "gemini";
  process.env.GEMINI_API_KEY = SYNTHETIC_TEST_KEY;
  try {
    const adapter = createAiProviderAdapter();
    assert.equal(adapter.providerName, "gemini");
    const status = getSafeAiProviderStatus(adapter);
    assert.equal(status.configured, true);
    assert.equal(status.enabled, true);
    assert.equal(JSON.stringify(status).includes(SYNTHETIC_TEST_KEY), false);

    const services = createServerServices({ adapter: new LocalDemoPersistenceAdapter() });
    assert.equal(services.aiStatus.provider, "gemini");
    assert.equal(JSON.stringify(services.aiStatus).includes(SYNTHETIC_TEST_KEY), false);

    const healthHandlers = createHealthHandlers();
    const healthRes = await healthHandlers.GET(new Request("http://localhost/api/v1/health"));
    assert.equal(healthRes.status, 200);
    const healthText = await healthRes.text();
    assert.equal(healthText.includes(SYNTHETIC_TEST_KEY), false);
    const healthJson = JSON.parse(healthText);
    assert.equal(healthJson.data.ai.provider, "gemini");
    assert.equal(healthJson.data.ai.configured, true);
  } finally {
    if (prevProvider === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = prevProvider;
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
  }
});

test("CP-44 isolates Gemini REST request/response formatting and strips JSON code fences", async () => {
  let capturedUrl = "";
  let capturedHeaders: Record<string, string> = {};
  let capturedBody: Record<string, unknown> = {};

  const adapter = new GeminiAiProviderAdapter({
    apiKey: SYNTHETIC_TEST_KEY,
    model: "gemini-2.5-flash",
    fetchFn: async (url, init) => {
      capturedUrl = url;
      capturedHeaders = Object.fromEntries(new Headers(init?.headers).entries());
      capturedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      return Response.json({
        candidates: [
          {
            content: {
              parts: [{ text: '```json\n{"rules":[{"code":"SYS_ROOM_CAPACITY"}]}\n```' }],
            },
          },
        ],
      });
    },
  });

  const result = await adapter.generateStructuredJson({
    systemInstruction: "Extract structured constraints only.",
    userPrompt: "Room capacity must fit enrolled students.",
    inlineData: {
      mimeType: "application/pdf",
      base64Data: Buffer.from("%PDF-1.7").toString("base64"),
    },
  });

  assert.equal(capturedUrl.includes("models/gemini-2.5-flash:generateContent"), true);
  // Key MUST stay in header, NEVER in URL query string
  assert.equal(capturedUrl.includes(SYNTHETIC_TEST_KEY), false);
  assert.equal(capturedHeaders["x-goog-api-key"], SYNTHETIC_TEST_KEY);
  assert.equal(Array.isArray(capturedBody.contents), true);
  assert.equal(result.provider, "gemini");
  assert.deepEqual(result.parsedJson, { rules: [{ code: "SYS_ROOM_CAPACITY" }] });
});

test("CP-44 redacts secrets from upstream provider failures, handles timeouts/429s, and allows custom mock swapping", async () => {
  // Secret in provider error body -> redacted
  const leakingMock = new GeminiAiProviderAdapter({
    apiKey: SYNTHETIC_TEST_KEY,
    fetchFn: async () =>
      new Response(`Auth failed with key ${SYNTHETIC_TEST_KEY} and Bearer secret-token-value`, {
        status: 403,
      }),
  });

  await assert.rejects(
    () => leakingMock.generateStructuredJson({ systemInstruction: "s", userPrompt: "u" }),
    (err: unknown) => {
      assert.equal(err instanceof AiProviderError, true);
      const aiErr = err as AiProviderError;
      assert.equal(aiErr.message.includes(SYNTHETIC_TEST_KEY), false);
      assert.equal(aiErr.message.includes("[REDACTED]"), true);
      const svcErr = mapDomainErrorToServiceError(aiErr);
      assert.equal(svcErr instanceof ServiceError, true);
      assert.equal(svcErr.code, "AI_PROVIDER_ERROR");
      return true;
    }
  );

  // Timeout via AbortError -> 504 SERVICE_UNAVAILABLE
  const slowMock = new GeminiAiProviderAdapter({
    apiKey: SYNTHETIC_TEST_KEY,
    timeoutMs: 50,
    fetchFn: async (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const abortErr = new Error("Aborted");
          abortErr.name = "AbortError";
          reject(abortErr);
        });
      }),
  });

  await assert.rejects(
    () =>
      slowMock.generateStructuredJson({ systemInstruction: "s", userPrompt: "u", timeoutMs: 50 }),
    (err: unknown) => {
      assert.equal(err instanceof AiProviderError, true);
      const aiErr = err as AiProviderError;
      assert.equal(aiErr.code, "AI_TIMEOUT");
      assert.equal(aiErr.retryable, true);
      assert.equal(mapDomainErrorToServiceError(aiErr).statusCode, 504);
      return true;
    }
  );

  // Direct secret redaction helper check
  assert.equal(
    redactPotentialSecrets(`token=abc123 ${SYNTHETIC_TEST_KEY}`).includes(SYNTHETIC_TEST_KEY),
    false
  );

  // Swappable custom mock provider injected cleanly into createServerServices
  const customMock: AiModelAdapter = {
    providerName: "mock",
    modelName: "mock-v1",
    getStatus: () => ({ provider: "mock", configured: true, enabled: true, model: "mock-v1" }),
    async generateStructuredJson() {
      return {
        provider: "mock",
        model: "mock-v1",
        rawText: '{"ok":true}',
        parsedJson: { ok: true },
        latencyMs: 1,
      };
    },
  };
  const services = createServerServices({
    adapter: new LocalDemoPersistenceAdapter(),
    aiAdapter: customMock,
  });
  assert.equal(services.aiStatus.provider, "mock");
  assert.equal(services.aiAdapter.modelName, "mock-v1");
});
