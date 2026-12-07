import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalCancelShipment } from "@/lib/server/globalTransport"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** POST /api/global/shipments/:shipmentId/cancel: buyer cancels; capacity released, delivery returns to pending. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ shipmentId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { shipmentId } = await route.params
    return globalResponse(ctx, await globalCancelShipment(shipmentId))
  }),
)
