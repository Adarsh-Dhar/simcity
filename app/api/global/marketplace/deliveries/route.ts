import { withDatabaseGuard } from "@/lib/server/availability"
import { globalMarketplaceDeliveries } from "@/lib/server/globalMarketplace"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/marketplace/deliveries?role=buyer|seller&state=: pending/completed material receipts. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const params = new URL(req.url).searchParams
    const role = params.get("role") === "seller" ? "seller" : "buyer"
    return globalResponse(ctx, await globalMarketplaceDeliveries(role, params.get("state") ?? undefined))
  }),
)
