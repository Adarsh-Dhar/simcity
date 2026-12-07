import { withDatabaseGuard } from "@/lib/server/availability"
import { globalMarketplaceStats } from "@/lib/server/globalMarketplace"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/marketplace/stats?materialId=: marketplace totals and open supply. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const materialId = new URL(req.url).searchParams.get("materialId") ?? undefined
    return globalResponse(ctx, await globalMarketplaceStats({ materialId }))
  }),
)
