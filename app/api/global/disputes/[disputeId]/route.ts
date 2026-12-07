import { withDatabaseGuard } from "@/lib/server/availability"
import { globalDisputeDetail } from "@/lib/server/globalGovernance"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/disputes/:disputeId: party-scoped detail incl. evidence. */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx, route: { params: Promise<{ disputeId: string }> }) => {
    const { disputeId } = await route.params
    return globalResponse(ctx, await globalDisputeDetail(disputeId))
  }),
)
