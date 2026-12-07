import { withDatabaseGuard } from "@/lib/server/availability"
import { globalWithdrawProposal } from "@/lib/server/globalTransport"
import { globalResponse } from "@/lib/server/globalHttp"
import { checkCsrf } from "@/lib/server/auth"
import { errorResponse, logRejection, withAuth } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** POST /api/global/routes/proposals/:proposalId/withdraw: creator withdraws; escrowed funds refund. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ proposalId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { proposalId } = await route.params
    return globalResponse(ctx, await globalWithdrawProposal(proposalId))
  }),
)
