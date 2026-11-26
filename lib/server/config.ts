import { z } from "zod"

/**
 * Server configuration. Secrets (database credentials, signing keys) are read
 * from environment variables only (Req 7.8). Nothing here logs values, and
 * validation errors name only the offending variables, never their contents
 * (Req 7.9).
 */

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  SESSION_SIGNING_KEY: z.string().min(32),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  ALLOWED_ORIGIN: z.string().min(1).optional(),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
})

export interface ServerConfig {
  readonly databaseUrl: string
  readonly sessionSigningKey: string
  readonly nodeEnv: "development" | "test" | "production"
  readonly allowedOrigin?: string
  readonly dbPoolMax: number
}

export class ConfigError extends Error {
  readonly variables: readonly string[]
  constructor(variables: readonly string[]) {
    // Only variable names are included; never values.
    super(`Invalid or missing environment configuration: ${variables.join(", ")}`)
    this.name = "ConfigError"
    this.variables = variables
  }
}

/** Variables that must be set when NODE_ENV is production (Req 28.7). */
export const REQUIRED_PRODUCTION_VARIABLES = ["DATABASE_URL", "SESSION_SIGNING_KEY", "ALLOWED_ORIGIN"] as const

/**
 * Production startup check: throws ConfigError naming every required variable
 * that is missing or empty (never values). No-op outside production.
 */
export function assertProductionConfig(env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV !== "production") return
  const missing: string[] = REQUIRED_PRODUCTION_VARIABLES.filter((k) => !env[k] || env[k]!.trim() === "")
  if (env.SESSION_SIGNING_KEY && env.SESSION_SIGNING_KEY.length < 32 && !missing.includes("SESSION_SIGNING_KEY")) {
    missing.push("SESSION_SIGNING_KEY")
  }
  if (missing.length > 0) throw new ConfigError(missing)
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  assertProductionConfig(env)
  const parsed = envSchema.safeParse(env)
  if (!parsed.success) {
    const names = Array.from(new Set(parsed.error.issues.map((i) => String(i.path[0] ?? "unknown"))))
    throw new ConfigError(names)
  }
  const e = parsed.data
  return Object.freeze({
    databaseUrl: e.DATABASE_URL,
    sessionSigningKey: e.SESSION_SIGNING_KEY,
    nodeEnv: e.NODE_ENV,
    allowedOrigin: e.ALLOWED_ORIGIN,
    dbPoolMax: e.DB_POOL_MAX,
  })
}

let cached: ServerConfig | undefined

/** Lazily loaded, memoized configuration for the running server process. */
export function getConfig(): ServerConfig {
  cached ??= loadConfig()
  return cached
}

/** Test helper: clears the memoized configuration. */
export function resetConfigCache(): void {
  cached = undefined
}

/** Safe-to-log view of the configuration with all secrets masked. */
export function redactedConfig(config: ServerConfig): Record<string, unknown> {
  return {
    databaseUrl: "[redacted]",
    sessionSigningKey: "[redacted]",
    nodeEnv: config.nodeEnv,
    allowedOrigin: config.allowedOrigin,
    dbPoolMax: config.dbPoolMax,
  }
}
