/**
 * External provider & persistence adapter boundary (CP-07 / CP-24 / CP-27).
 * Isolates local/Supabase persistence (CP-24), RLS/access guards (CP-27),
 * and Gemini AI providers (CP-44).
 */

export const SERVER_ADAPTERS_LAYER = "server-adapters" as const;

export {
  EntityNotFoundError,
  PersistenceError,
  PersistenceUnavailableError,
  PublishedImmutableError,
  VersionConflictError,
  type PersistenceAdapter,
  type PersistenceHealth,
  type RepositoryContext,
  type ExtractionCorrectionEntry,
  type TrackedExtractionRecord,
  type WorkspaceCreateInput,
  type WorkspaceImportProvenance,
  type WorkspaceUpdatePatch,
} from "./persistence.types.ts";

export { LocalDemoPersistenceAdapter, type LocalDemoAdapterOptions } from "./persistence.local.ts";

export { SupabasePersistenceAdapter, type SupabaseAdapterConfig } from "./persistence.supabase.ts";

export {
  createPersistenceAdapter,
  getDefaultPersistenceAdapter,
  type PersistenceFactoryOptions,
} from "./persistence.factory.ts";

export {
  AccessControlError,
  assertCanCreateWorkspace,
  assertWorkspaceAccess,
  type AccessPrincipal,
  type WorkspaceAccessAction,
} from "./persistence.access.ts";

export {
  AiProviderError,
  assertServerOnlyAiContext,
  redactPotentialSecrets,
  type AiGenerateStructuredRequest,
  type AiGenerateStructuredResponse,
  type AiModelAdapter,
  type AiProviderErrorCode,
  type AiProviderStatus,
} from "./ai.types.ts";

export { DisabledAiProviderAdapter } from "./ai.disabled.ts";

export {
  DEFAULT_GEMINI_MODEL,
  GeminiAiProviderAdapter,
  type GeminiAdapterOptions,
  type GeminiFetchFn,
} from "./ai.gemini.ts";

export {
  createAiProviderAdapter,
  getSafeAiProviderStatus,
  type CreateAiProviderAdapterOptions,
} from "./ai.factory.ts";
