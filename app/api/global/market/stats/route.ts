import { withDatabaseGuard } from "@/lib/server/availability"
import { globalMarketStats } from "@/lib/server/globalEconomy"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/market/stats?itemId=&days=: price history + global price index. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const params = new URL(req.url).searchParams
    const days = Number(params.get("days"))
    return globalResponse(ctx, await globalMarketStats(params.get("itemId") ?? undefined, Number.isFinite(days) ? days : undefined))
  }),
)
