/**
 * Server-only environment bridge for `src/server/*` modules (CP-24).
 */

export {
  getSafeEnvSummary,
  getServerEnv,
  validateServerEnv,
  type PersistenceProvider,
  type SafeEnvSummary,
  type ServerEnv,
} from "../lib/env.server.ts";
