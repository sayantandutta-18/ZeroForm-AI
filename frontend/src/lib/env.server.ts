import { EnvConfigError, validatePublicEnv, type PublicEnv } from "./env.public.ts";

export type NodeEnvironment = "development" | "test" | "production";
export type PersistenceProvider = "local" | "supabase";
export type AiProvider = "none" | "gemini";

export interface ServerEnv extends PublicEnv {
  nodeEnv: NodeEnvironment;
  persistenceProvider: PersistenceProvider;
  databaseUrl?: string;
  supabaseUrl?: string;
  supabaseServiceRoleKey?: string;
  aiProvider: AiProvider;
  geminiApiKey?: string;
  sessionSecret?: string;
}

export interface SafeEnvSummary {
  nodeEnv: NodeEnvironment;
  appName: string;
  appUrl: string;
  demoMode: boolean;
  persistenceProvider: PersistenceProvider;
  aiProvider: AiProvider;
  databaseConfigured: boolean;
  aiConfigured: boolean;
  sessionSecretConfigured: boolean;
}

const VALID_NODE_ENVS = new Set<NodeEnvironment>(["development", "test", "production"]);
const VALID_PERSISTENCE_PROVIDERS = new Set<PersistenceProvider>(["local", "supabase"]);
const VALID_AI_PROVIDERS = new Set<AiProvider>(["none", "gemini"]);

function assertServerOnlyContext(): void {
  if (typeof window !== "undefined") {
    throw new Error("Server environment configuration cannot be accessed in browser code.");
  }
}

function readOptionalNonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function isValidUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return Boolean(parsed.protocol && parsed.host);
  } catch {
    return false;
  }
}

export function validateServerEnv(
  source: Record<string, string | undefined> = process.env,
  options: { requireProductionSecrets?: boolean } = {}
): ServerEnv {
  assertServerOnlyContext();

  const publicEnv = validatePublicEnv({
    NEXT_PUBLIC_APP_NAME: source.NEXT_PUBLIC_APP_NAME,
    NEXT_PUBLIC_APP_URL: source.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_DEMO_MODE: source.NEXT_PUBLIC_DEMO_MODE,
  });

  const missingKeys: string[] = [];
  const invalidKeys: string[] = [];

  const rawNodeEnv = readOptionalNonEmpty(source.NODE_ENV) ?? "development";
  if (!VALID_NODE_ENVS.has(rawNodeEnv as NodeEnvironment)) {
    invalidKeys.push("NODE_ENV");
  }

  const rawPersistence = readOptionalNonEmpty(source.PERSISTENCE_PROVIDER) ?? "local";
  if (!VALID_PERSISTENCE_PROVIDERS.has(rawPersistence as PersistenceProvider)) {
    invalidKeys.push("PERSISTENCE_PROVIDER");
  }

  const rawAiProvider = readOptionalNonEmpty(source.AI_PROVIDER) ?? "none";
  if (!VALID_AI_PROVIDERS.has(rawAiProvider as AiProvider)) {
    invalidKeys.push("AI_PROVIDER");
  }

  const databaseUrl = readOptionalNonEmpty(source.DATABASE_URL);
  const supabaseUrl = readOptionalNonEmpty(source.SUPABASE_URL);
  const supabaseServiceRoleKey = readOptionalNonEmpty(source.SUPABASE_SERVICE_ROLE_KEY);
  const geminiApiKey = readOptionalNonEmpty(source.GEMINI_API_KEY);
  const sessionSecret = readOptionalNonEmpty(source.SESSION_SECRET);

  if (rawPersistence === "supabase") {
    if (!databaseUrl) {
      missingKeys.push("DATABASE_URL");
    } else if (!isValidUrl(databaseUrl)) {
      invalidKeys.push("DATABASE_URL");
    }

    if (!supabaseUrl) {
      missingKeys.push("SUPABASE_URL");
    } else if (!isValidUrl(supabaseUrl)) {
      invalidKeys.push("SUPABASE_URL");
    }

    if (!supabaseServiceRoleKey) {
      missingKeys.push("SUPABASE_SERVICE_ROLE_KEY");
    }
  }

  if (rawAiProvider === "gemini" && !geminiApiKey) {
    missingKeys.push("GEMINI_API_KEY");
  }

  const requireProductionSecrets =
    options.requireProductionSecrets ??
    (rawNodeEnv === "production" &&
      !publicEnv.demoMode &&
      source.NEXT_PHASE !== "phase-production-build");

  if (requireProductionSecrets) {
    if (!sessionSecret) {
      missingKeys.push("SESSION_SECRET");
    } else if (sessionSecret.length < 32) {
      invalidKeys.push("SESSION_SECRET");
    }
  } else if (sessionSecret && sessionSecret.length < 32) {
    invalidKeys.push("SESSION_SECRET");
  }

  if (missingKeys.length > 0 || invalidKeys.length > 0) {
    const parts: string[] = [];
    if (missingKeys.length > 0) {
      parts.push(`missing required variable(s): ${missingKeys.join(", ")}`);
    }
    if (invalidKeys.length > 0) {
      parts.push(`invalid variable(s): ${invalidKeys.join(", ")}`);
    }
    throw new EnvConfigError(
      `Environment configuration failed (${parts.join("; ")}). Check frontend/.env.local against frontend/.env.example.`,
      missingKeys,
      invalidKeys
    );
  }

  return {
    ...publicEnv,
    nodeEnv: rawNodeEnv as NodeEnvironment,
    persistenceProvider: rawPersistence as PersistenceProvider,
    databaseUrl,
    supabaseUrl,
    supabaseServiceRoleKey,
    aiProvider: rawAiProvider as AiProvider,
    geminiApiKey,
    sessionSecret,
  };
}

export function getServerEnv(): ServerEnv {
  return validateServerEnv(process.env);
}

export function getSafeEnvSummary(env: ServerEnv): SafeEnvSummary {
  return {
    nodeEnv: env.nodeEnv,
    appName: env.appName,
    appUrl: env.appUrl,
    demoMode: env.demoMode,
    persistenceProvider: env.persistenceProvider,
    aiProvider: env.aiProvider,
    databaseConfigured: Boolean(env.databaseUrl && env.supabaseUrl && env.supabaseServiceRoleKey),
    aiConfigured: Boolean(env.geminiApiKey),
    sessionSecretConfigured: Boolean(env.sessionSecret),
  };
}
