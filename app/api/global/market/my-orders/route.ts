import { withDatabaseGuard } from "@/lib/server/availability"
import { globalMyOrders } from "@/lib/server/globalEconomy"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const STATUSES = new Set(["open", "partially_filled", "filled", "cancelled", "expired", "failed"])

/** GET /api/global/market/my-orders?status=: this city's orders. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const status = new URL(req.url).searchParams.get("status") ?? undefined
    return globalResponse(ctx, await globalMyOrders(status && STATUSES.has(status) ? status : undefined))
  }),
)
