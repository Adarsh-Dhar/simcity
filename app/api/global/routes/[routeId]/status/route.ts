import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalSetRouteStatus } from "@/lib/server/globalTransport"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Schema = z
  .object({
    action: z.enum(["disrupt", "restore", "retire"]),
    reason: z.string().max(200).optional(),
  })
  .strict()

/** POST /api/global/routes/:routeId/status: disrupt / restore / retire (endpoint cities). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ routeId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { routeId } = await route.params
    return withValidation(Schema, async (_req, body) =>
      globalResponse(ctx, await globalSetRouteStatus(routeId, body.action, body.reason)),
    )(req, ctx)
  }),
)
