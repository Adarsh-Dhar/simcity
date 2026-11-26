import { ERROR_CODES } from "../shared/errorCodes"
import { errorResponse, resolveCall, type RequestContext } from "./http"

/**
 * Degraded Database availability handling (Req 32.6, 32.7).
 *
 * Handlers wrapped in `withDatabaseGuard` answer 503 `database_unavailable`
 * within 5 seconds when the Database cannot be reached, without partial work,
 * and write a structured log entry.
 */

export const DB_RESPONSE_DEADLINE_MS = 5000
export const HEALTH_TIMEOUT_MS = 2000

export class DatabaseTimeoutError extends Error {
  constructor(ms: number) {
    super(`database operation exceeded ${ms} ms`)
    this.name = "DatabaseTimeoutError"
  }
}

const CONNECTION_ERROR_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EPIPE",
  "57P01", // admin_shutdown
  "57P02", // crash_shutdown
  "57P03", // cannot_connect_now
  "08000",
  "08001",
  "08003",
  "08004",
  "08006",
])

/** True for errors meaning the Database cannot be reached or did not respond in time. */
export function isDatabaseUnavailable(err: unknown): boolean {
  if (err instanceof DatabaseTimeoutError) return true
  if (typeof err !== "object" || err === null) return false
  const e = err as { code?: unknown; message?: unknown; errors?: unknown }
  if (typeof e.code === "string" && CONNECTION_ERROR_CODES.has(e.code)) return true
  if (Array.isArray(e.errors) && e.errors.length > 0 && e.errors.every(isDatabaseUnavailable)) return true // AggregateError
  const msg = typeof e.message === "string" ? e.message : ""
  return /timeout exceeded when trying to connect|connection terminated|Connection terminated|ECONNREFUSED/i.test(msg)
}

/** Rejects with DatabaseTimeoutError if `promise` does not settle within `ms`. */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new DatabaseTimeoutError(ms)), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

/** Logs a structured entry for an unavailable Database (Req 32.7). No request bodies or secrets. */
export function logDatabaseUnavailable(requestId: string, err: unknown): void {
  console.error(
    JSON.stringify({
      event: "database_unavailable",
      requestId,
      reason: err instanceof Error ? err.name : "unknown",
      code: (err as { code?: string } | null)?.code ?? "",
      ts: new Date().toISOString(),
    }),
  )
}

export function databaseUnavailableResponse(ctx: RequestContext, err: unknown): Response {
  logDatabaseUnavailable(ctx.requestId, err)
  return errorResponse(503, ERROR_CODES.databaseUnavailable, undefined, { "Retry-After": "5" })
}

/**
 * Wraps a Route Handler. The handler is raced against a 5 s deadline; a
 * connection error or the deadline yields 503 `database_unavailable`.
 * Other errors are rethrown unchanged.
 */
export function withDatabaseGuard<A extends unknown[]>(
  handler: (req: Request, ctx: RequestContext, ...rest: A) => Promise<Response> | Response,
  deadlineMs = DB_RESPONSE_DEADLINE_MS,
): (req: Request, ctx?: unknown, ...rest: Partial<A>) => Promise<Response> {
  return async (req, second, ...restIn) => {
    const [ctx, rest] = resolveCall<A>(req, second, restIn)
    try {
      return await withTimeout(Promise.resolve(handler(req, ctx, ...rest)), deadlineMs)
    } catch (err) {
      if (isDatabaseUnavailable(err)) return databaseUnavailableResponse(ctx, err)
      throw err
    }
  }
}
