import { withDatabaseGuard } from "@/lib/server/availability"
import { globalSnapshot, globalVisitStart } from "@/lib/server/global"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * POST /api/global/cities/:cityId/visit: records a global visit start
 * (privacy-safe aggregate + attributed when logged in) and returns the public
 * snapshot used to render the city read-only. This is a NEW flow — it does
 * not touch the local /api/visits/:cityId contract.
 */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ cityId: string }> }) => {
    const { cityId } = await route.params
    const visit = await globalVisitStart(cityId)
    if (!visit.ok) return globalResponse(ctx, visit)
    const snap = await globalSnapshot(cityId)
    return globalResponse(ctx, snap)
  }),
)
