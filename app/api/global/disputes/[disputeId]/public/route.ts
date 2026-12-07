import { withDatabaseGuard } from "@/lib/server/availability"
import { globalPublicDispute } from "@/lib/server/globalGovernance"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/disputes/:disputeId/public: privacy-safe projection (no evidence). */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx, route: { params: Promise<{ disputeId: string }> }) => {
    const { disputeId } = await route.params
    return globalResponse(ctx, await globalPublicDispute(disputeId))
  }),
)
