import { withDatabaseGuard } from "@/lib/server/availability"
import "@/lib/server/auth"
import { errorResponse, logRejection, okResponse, withAuth } from "@/lib/server/http"
import { convertLegacyTrade } from "@/lib/server/legacyTrade"
import { getRegionMap } from "@/lib/server/regions"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/region: the Region_Map of the Account's Region (Req 19.3). */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx) => {
    const serverTime = Date.now()
    const r = await getRegionMap(ctx.accountId, serverTime)
    if (!r.ok) {
      logRejection(ctx.requestId, ctx.accountId, r.error)
      return errorResponse(404, r.error)
    }
    await convertLegacyTrade(ctx.accountId)
    return okResponse({ region: r.region, serverTime }, { headers: { "Cache-Control": "no-store" } })
  }),
)
