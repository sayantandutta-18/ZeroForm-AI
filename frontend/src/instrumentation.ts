import { EnvConfigError } from "./lib/env.public";
import { validateServerEnv } from "./lib/env.server";

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    try {
      validateServerEnv(process.env);
    } catch (error) {
      if (error instanceof EnvConfigError) {
        console.error(`[ZeroForm AI] ${error.message}`);
        if (process.env.NEXT_PHASE !== "phase-production-build") {
          process.exit(1);
        }
      }
      throw error;
    }
  }
}
