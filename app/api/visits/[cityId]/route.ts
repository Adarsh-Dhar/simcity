import { withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, logRejection, okResponse, withAuth } from "@/lib/server/http"
import { getVisitListings, getVisitSnapshot } from "@/lib/server/visits"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/visits/:cityId: read-only snapshot of a City (Req 20.1, 20.2).
 * A request naming any Action (`?action=` or `?kind=`) is `read_only` (Req 20.4).
 */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ cityId: string }> }) => {
    const params = new URL(req.url).searchParams
    if (params.has("action") || params.has("kind")) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.readOnly)
      return errorResponse(403, ERROR_CODES.readOnly)
    }
    const { cityId } = await route.params
    const r = await getVisitSnapshot(cityId)
    if (!r.ok) {
      logRejection(ctx.requestId, ctx.accountId, r.error)
      return errorResponse(404, r.error)
    }
    const listings = await getVisitListings(cityId)
    return okResponse({ snapshot: r.snapshot, listings, serverTime: Date.now() }, { headers: { "Cache-Control": "no-store" } })
  }),
)

/** Every non-GET method on a Visit names an Action and is rejected without touching state (Req 20.4). */
const readOnly = withDatabaseGuard(
  withAuth(async (_req, ctx) => {
    logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.readOnly)
    return errorResponse(403, ERROR_CODES.readOnly)
  }),
)
export const POST = readOnly
export const PUT = readOnly
export const PATCH = readOnly
export const DELETE = readOnly
