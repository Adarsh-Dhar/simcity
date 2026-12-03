/**
 * Server configuration for the Devvit port. There is no database URL or
 * signing key: persistence is Devvit Redis and identity comes from Reddit.
 */

export interface ServerConfig {
  readonly nodeEnv: "development" | "test" | "production"
  readonly allowedOrigin?: string
}

export class ConfigError extends Error {
  readonly variables: readonly string[]
  constructor(variables: readonly string[]) {
    super(`Invalid or missing environment configuration: ${variables.join(", ")}`)
    this.name = "ConfigError"
    this.variables = variables
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const nodeEnv = env.NODE_ENV === "production" || env.NODE_ENV === "test" ? env.NODE_ENV : "development"
  return Object.freeze({
    nodeEnv,
    allowedOrigin: env.ALLOWED_ORIGIN || undefined,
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

/** Safe-to-log view of the configuration. */
export function redactedConfig(config: ServerConfig): Record<string, unknown> {
  return {
    nodeEnv: config.nodeEnv,
    allowedOrigin: config.allowedOrigin,
  }
}
