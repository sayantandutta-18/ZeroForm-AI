export interface PublicEnv {
  appName: string;
  appUrl: string;
  demoMode: boolean;
}

export class EnvConfigError extends Error {
  readonly missingKeys: string[];
  readonly invalidKeys: string[];

  constructor(message: string, missingKeys: string[] = [], invalidKeys: string[] = []) {
    super(message);
    this.name = "EnvConfigError";
    this.missingKeys = missingKeys;
    this.invalidKeys = invalidKeys;
  }
}

function parseBooleanFlag(raw: string | undefined, defaultValue: boolean, key: string): boolean {
  if (raw === undefined || raw.trim() === "") {
    return defaultValue;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === "true" || normalized === "1") {
    return true;
  }
  if (normalized === "false" || normalized === "0") {
    return false;
  }
  throw new EnvConfigError(
    `Invalid public environment configuration: ${key} must be "true" or "false".`,
    [],
    [key]
  );
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function validatePublicEnv(
  raw: {
    NEXT_PUBLIC_APP_NAME?: string;
    NEXT_PUBLIC_APP_URL?: string;
    NEXT_PUBLIC_DEMO_MODE?: string;
  } = {
    NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_DEMO_MODE: process.env.NEXT_PUBLIC_DEMO_MODE,
  }
): PublicEnv {
  const appName = raw.NEXT_PUBLIC_APP_NAME?.trim() || "ZeroForm AI";
  const appUrl = raw.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";

  if (!isValidHttpUrl(appUrl)) {
    throw new EnvConfigError(
      "Invalid public environment configuration: NEXT_PUBLIC_APP_URL must be a valid http(s) URL.",
      [],
      ["NEXT_PUBLIC_APP_URL"]
    );
  }

  const demoMode = parseBooleanFlag(raw.NEXT_PUBLIC_DEMO_MODE, true, "NEXT_PUBLIC_DEMO_MODE");

  return {
    appName,
    appUrl,
    demoMode,
  };
}

export function getPublicEnv(): PublicEnv {
  return validatePublicEnv();
}
