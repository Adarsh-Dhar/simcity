import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalAckMaterial } from "@/lib/server/globalProjects"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Schema = z.object({ outcome: z.enum(["delivered", "failed"]) }).strict()

/** POST /api/global/projects/:projectId/materials/:deliveryId/ack: coordinator receipt. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ projectId: string; deliveryId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { projectId, deliveryId } = await route.params
    return withValidation(Schema, async (_req, body) => globalResponse(ctx, await globalAckMaterial(projectId, deliveryId, body.outcome)))(req, ctx)
  }),
)
