import type { Deps } from "./processor";
import { createSupabaseStore } from "./supabase-store";
import { createTextBeeProvider, readTextBeeConfig } from "./textbee";

export class ConfigurationError extends Error {}

/** Real dependencies for production use. Throws ConfigurationError when env vars are missing. */
export function createRuntimeDeps(): Deps {
  const config = readTextBeeConfig();

  if (!config) {
    throw new ConfigurationError("TEXTBEE_API_KEY is not configured.");
  }

  return {
    store: createSupabaseStore(),
    sms: createTextBeeProvider(config),
  };
}
