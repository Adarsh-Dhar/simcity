import { withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, logRejection, okResponse, withAuth } from "@/lib/server/http"
import { listActiveEvents } from "@/lib/server/regionEvents"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/region/events: active Regional_Events with countdown, own score and top 10 (Req 23.5). */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx) => {
    const r = await listActiveEvents(ctx.accountId)
    if (!r.ok) {
      logRejection(ctx.requestId, ctx.accountId, r.error)
      return errorResponse(404, r.error, r.fields)
    }
    return okResponse({ events: r.events, serverTime: r.serverTime }, { headers: { "Cache-Control": "no-store" } })
  }),
)
