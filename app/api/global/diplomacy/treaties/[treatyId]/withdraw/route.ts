import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalWithdrawTreaty } from "@/lib/server/globalDiplomacy"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** POST /api/global/diplomacy/treaties/:treatyId/withdraw */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ treatyId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { treatyId } = await route.params
    return globalResponse(ctx, await globalWithdrawTreaty(treatyId))
  }),
)
