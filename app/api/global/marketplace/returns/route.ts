import { withDatabaseGuard } from "@/lib/server/availability"
import { globalMarketplaceReturns } from "@/lib/server/globalMarketplace"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/marketplace/returns?state=: unsold units queued to return to this city. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const state = new URL(req.url).searchParams.get("state") ?? undefined
    return globalResponse(ctx, await globalMarketplaceReturns(state))
  }),
)
