import { withDatabaseGuard } from "@/lib/server/availability"
import { globalProposalDetail } from "@/lib/server/globalTransport"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/routes/proposals/:proposalId: proposal + approvals + contributions. */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx, route: { params: Promise<{ proposalId: string }> }) => {
    const { proposalId } = await route.params
    return globalResponse(ctx, await globalProposalDetail(proposalId))
  }),
)
