import { withDatabaseGuard } from "@/lib/server/availability"
import { globalMarketplaceMyListings } from "@/lib/server/globalMarketplace"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/marketplace/my-listings?status=: this city's listings. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const status = new URL(req.url).searchParams.get("status") ?? undefined
    return globalResponse(ctx, await globalMarketplaceMyListings(status))
  }),
)
