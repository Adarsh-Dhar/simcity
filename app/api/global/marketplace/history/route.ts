import { withDatabaseGuard } from "@/lib/server/availability"
import { globalMarketplaceHistory } from "@/lib/server/globalMarketplace"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/marketplace/history?role=&materialId=: this city's trade history. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const params = new URL(req.url).searchParams
    const roleParam = params.get("role")
    const role = roleParam === "buyer" || roleParam === "seller" ? roleParam : undefined
    return globalResponse(ctx, await globalMarketplaceHistory(role, params.get("materialId") ?? undefined))
  }),
)
