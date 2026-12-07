import { errorResponse, logRejection, okResponse, type RequestContext } from "./http"
import { ERROR_CODES } from "../shared/errorCodes"
import type { GlobalResult } from "./global"

/**
 * Maps a shared-service result onto the game's `{ok}` response convention.
 * The shared service is a separate availability domain: unreachable or
 * unconfigured degrades to 503 database_unavailable rather than breaking
 * local gameplay.
 */
export function globalResponse<T extends Record<string, unknown>>(
  ctx: RequestContext,
  r: GlobalResult<T>,
  pick?: (j: T & { ok: true }) => Record<string, unknown>,
): Response {
  if (!r.ok) {
    logRejection(ctx.requestId, ctx.accountId, `global_${r.error}`)
    if (r.error === "not_found") return errorResponse(404, ERROR_CODES.notFound)
    if (r.error === "unauthenticated") return errorResponse(401, ERROR_CODES.unauthenticated)
    return errorResponse(503, ERROR_CODES.databaseUnavailable)
  }
  const { ok: _ok, ...rest } = r as Record<string, unknown>
  const body = pick ? pick(r as T & { ok: true }) : rest
  return okResponse({ ...body, serverTime: Date.now() })
}
