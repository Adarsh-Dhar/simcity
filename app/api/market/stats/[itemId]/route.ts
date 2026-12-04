import { isStorableId } from "@/lib/game/trade"
import { withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, okResponse, withAuth } from "@/lib/server/http"
import { regionOf } from "@/lib/server/market"
import { getPriceStatsWithHistory } from "@/lib/server/marketStats"
import { ERROR_CODES } from "@/lib/shared/errorCodes"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/market/stats/:itemId: Price_Statistics for the item in the caller's Region (Req 17.3-17.5). */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx, route: { params: Promise<{ itemId: string }> }) => {
    const { itemId } = await route.params
    if (!isStorableId(itemId)) return errorResponse(400, ERROR_CODES.itemNotTradable, { itemId: "not_tradable" })
    const regionId = await regionOf(ctx.accountId)
    if (!regionId) return errorResponse(404, ERROR_CODES.notFound, { region: "no_region" })
    const serverTime = Date.now()
    const { history, ...stats } = await getPriceStatsWithHistory(regionId, itemId, serverTime)
    return okResponse({ itemId, regionId, stats, history, serverTime }, { headers: { "Cache-Control": "no-store" } })
  }),
)
