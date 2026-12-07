import { withDatabaseGuard } from "@/lib/server/availability"
import { globalOrderBook } from "@/lib/server/globalEconomy"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, okResponse, withAuth } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/market/book?itemId=&side=: aggregated price levels (public). */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const params = new URL(req.url).searchParams
    const itemId = params.get("itemId")
    if (!itemId) return errorResponse(400, ERROR_CODES.invalidRequest)
    const side = params.get("side") === "sell" ? "sell" : "buy"
    const r = await globalOrderBook(itemId, side)
    if (!r.ok) return globalResponse(ctx, r)
    return okResponse({ levels: (r as { levels?: unknown }).levels ?? [], itemId, side, serverTime: Date.now() })
  }),
)
