import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalPayMaintenance } from "@/lib/server/globalTransport"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Schema = z
  .object({
    amount: z.number().int().positive(),
    idempotencyKey: z.string().min(1).max(128).optional(),
  })
  .strict()

/** POST /api/global/routes/:routeId/maintain: pay the CC maintenance fee (either endpoint city). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ routeId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { routeId } = await route.params
    return withValidation(Schema, async (_req, body) =>
      globalResponse(ctx, await globalPayMaintenance(routeId, body.amount, body.idempotencyKey)),
    )(req, ctx)
  }),
)
