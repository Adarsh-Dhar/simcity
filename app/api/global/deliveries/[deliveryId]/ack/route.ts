import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalAckDelivery } from "@/lib/server/globalEconomy"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Schema = z
  .object({
    outcome: z.enum(["delivered", "failed"]),
    idempotencyKey: z.string().min(1).max(128).optional(),
  })
  .strict()

/** POST /api/global/deliveries/:deliveryId/ack: confirm or fail a delivery claim (idempotent). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx, route: { params: Promise<{ deliveryId: string }> }) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const { deliveryId } = await route.params
    return withValidation(Schema, async (_req, body) =>
      globalResponse(ctx, await globalAckDelivery(deliveryId, body.outcome, body.idempotencyKey)),
    )(req, ctx)
  }),
)
