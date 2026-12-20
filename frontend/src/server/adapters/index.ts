/**
 * External provider & persistence adapter boundary (CP-07).
 * Isolates local/Supabase persistence (CP-24) and Gemini AI providers (CP-44).
 */
export const SERVER_ADAPTERS_LAYER = "server-adapters" as const;
