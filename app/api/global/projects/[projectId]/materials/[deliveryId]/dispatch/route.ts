import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalDispatchMaterial } from "@/lib/server/globalProjects"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** POST /api/global/projects/:projectId/materials/:deliveryId/dispatch */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ projectId: string; deliveryId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { projectId, deliveryId } = await route.params
    return globalResponse(ctx, await globalDispatchMaterial(projectId, deliveryId))
  }),
)
