/**
 * Server-only persistence provider selector (CP-24).
 */

import { getServerEnv, type ServerEnv } from "../env.ts";
import { LocalDemoPersistenceAdapter } from "./persistence.local.ts";
import { SupabasePersistenceAdapter } from "./persistence.supabase.ts";
import type { PersistenceAdapter } from "./persistence.types.ts";

export interface PersistenceFactoryOptions {
  env?: Pick<
    ServerEnv,
    "persistenceProvider" | "databaseUrl" | "supabaseUrl" | "supabaseServiceRoleKey"
  >;
  localStorageFilePath?: string;
}

export function createPersistenceAdapter(
  options: PersistenceFactoryOptions = {}
): PersistenceAdapter {
  const env = options.env ?? getServerEnv();
  if (env.persistenceProvider === "supabase") {
    return new SupabasePersistenceAdapter({
      databaseUrl: env.databaseUrl,
      supabaseUrl: env.supabaseUrl,
      supabaseServiceRoleKey: env.supabaseServiceRoleKey,
    });
  }

  return new LocalDemoPersistenceAdapter({
    storageFilePath: options.localStorageFilePath,
  });
}

const globalForPersistence = globalThis as typeof globalThis & {
  __zeroformPersistenceAdapter?: PersistenceAdapter;
};

export function getDefaultPersistenceAdapter(): PersistenceAdapter {
  if (!globalForPersistence.__zeroformPersistenceAdapter) {
    const localStorageFilePath = process.env.ZEROFORM_LOCAL_DB_PATH?.trim() || undefined;
    globalForPersistence.__zeroformPersistenceAdapter = createPersistenceAdapter({
      localStorageFilePath,
    });
  }
  return globalForPersistence.__zeroformPersistenceAdapter;
}
