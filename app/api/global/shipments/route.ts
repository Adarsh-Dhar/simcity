import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { globalListShipments, globalProposeShipment } from "@/lib/server/globalTransport"
import { globalResponse } from "@/lib/server/globalHttp"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const ROLES = new Set(["buyer", "seller"])
const STATES = new Set(["booked", "in_transit", "arrived", "held", "cancelled", "failed"])

/** GET /api/global/shipments?role=&state=: this city's shipments. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const params = new URL(req.url).searchParams
    const role = params.get("role")
    const state = params.get("state")
    return globalResponse(
      ctx,
      await globalListShipments({
        role: role && ROLES.has(role) ? (role as "buyer" | "seller") : undefined,
        state: state && STATES.has(state) ? state : undefined,
      }),
    )
  }),
)

const Schema = z.object({ deliveryId: z.string().min(1).max(64) }).strict()

/** POST /api/global/shipments: route a pending delivery over the global graph. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(Schema, async (_req, body) =>
      globalResponse(ctx, await globalProposeShipment(body.deliveryId)),
    )(req, ctx)
  }),
)
