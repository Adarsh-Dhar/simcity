import { withDatabaseGuard } from "@/lib/server/availability"
import { isStorableId } from "@/lib/game/trade"
import { errorResponse, okResponse, withAuth } from "@/lib/server/http"
import { getOrderBook, regionOf } from "@/lib/server/market"
import { ERROR_CODES } from "@/lib/shared/errorCodes"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/market/orders/:id, where `id` is the item id: the Order_Book for
 * that item in the caller's Region, up to 10 price levels per side (Req 13.11).
 */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx, route: { params: Promise<{ id: string }> }) => {
    const { id } = await route.params
    if (!isStorableId(id)) return errorResponse(400, ERROR_CODES.itemNotTradable, { id: "not_tradable" })
    const regionId = await regionOf(ctx.accountId)
    if (!regionId) return errorResponse(404, ERROR_CODES.notFound, { region: "no_region" })
    const book = await getOrderBook(regionId, id)
    return okResponse({ book }, { headers: { "Cache-Control": "no-store" } })
  }),
)
