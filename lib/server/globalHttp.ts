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
    if (r.error === "forbidden" || r.error === "marketplace_trade_not_allowed") {
      return errorResponse(403, r.error === "marketplace_trade_not_allowed" ? ERROR_CODES.marketplaceTradeNotAllowed : ERROR_CODES.forbidden)
    }
    if (r.error === "marketplace_rank_required") {
      const d = r.details ?? {}
      const fields = Object.fromEntries(
        (["requiredRank", "requiredRankLabel", "currentRank"] as const)
          .filter((k) => typeof d[k] === "string")
          .map((k) => [k, String(d[k])]),
      )
      return errorResponse(403, ERROR_CODES.marketplaceRankRequired, fields)
    }
    if (r.error === "insufficient_cc") return errorResponse(409, ERROR_CODES.insufficientCc)
    if (r.error === "insufficient_stock") return errorResponse(409, ERROR_CODES.insufficientStock)
    if (r.error === "listing_unavailable") return errorResponse(409, ERROR_CODES.listingUnavailable)
    if (r.error === "city_daily_limit" || r.error === "member_daily_limit") return errorResponse(429, ERROR_CODES.limitExceeded)
    if (r.error === "restricted_good" || r.error === "city_not_active") return errorResponse(403, ERROR_CODES.forbidden)
    if (r.status !== undefined && r.status >= 400 && r.status < 500) return errorResponse(r.status, ERROR_CODES.invalidRequest)
    return errorResponse(503, ERROR_CODES.databaseUnavailable)
  }
  const { ok: _ok, ...rest } = r as Record<string, unknown>
  const body = pick ? pick(r as T & { ok: true }) : rest
  return okResponse({ ...body, serverTime: Date.now() })
}
