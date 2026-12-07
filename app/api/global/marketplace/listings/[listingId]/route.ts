import { withDatabaseGuard } from "@/lib/server/availability"
import { globalMarketplaceListing } from "@/lib/server/globalMarketplace"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/marketplace/listings/:listingId: one listing. */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx, route: { params: Promise<{ listingId: string }> }) => {
    const { listingId } = await route.params
    return globalResponse(ctx, await globalMarketplaceListing(listingId))
  }),
)
