import { withDatabaseGuard } from "@/lib/server/availability"
import { globalMarketplaceMyPurchases } from "@/lib/server/globalMarketplace"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/marketplace/my-purchases?role=buyer|seller: this city's purchases. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const role = new URL(req.url).searchParams.get("role") === "seller" ? "seller" : "buyer"
    return globalResponse(ctx, await globalMarketplaceMyPurchases(role))
  }),
)
