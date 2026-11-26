import { withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, logRejection, okResponse, withAuth } from "@/lib/server/http"
import { SEARCH_MAX_RESULTS, SEARCH_MIN_CHARS, searchAccounts } from "@/lib/server/friends"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/friends/search?q=: up to 20 Accounts whose username matches `q` (2+ characters; Req 4.2). */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const q = (new URL(req.url).searchParams.get("q") ?? "").trim()
    if (q.length < SEARCH_MIN_CHARS || q.length > 64) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.invalidRequest)
      return errorResponse(400, ERROR_CODES.invalidRequest, { q: "length" })
    }
    const results = await searchAccounts(q, SEARCH_MAX_RESULTS, ctx.accountId)
    return okResponse({ results }, { headers: { "Cache-Control": "no-store" } })
  }),
)
