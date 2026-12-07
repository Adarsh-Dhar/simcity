import { withDatabaseGuard } from "@/lib/server/availability"
import { globalGovProposal } from "@/lib/server/globalGovernance"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/governance/proposals/:proposalId: proposal + per-city votes. */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx, route: { params: Promise<{ proposalId: string }> }) => {
    const { proposalId } = await route.params
    return globalResponse(ctx, await globalGovProposal(proposalId))
  }),
)
