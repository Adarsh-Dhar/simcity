import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { isDatabaseUnavailable, withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { hashRequest } from "@/lib/server/idempotency"
import { requestCargoShip } from "@/lib/server/port"
import { portOutcomeResponse } from "@/lib/server/portHttp"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const RequestSchema = z
  .object({
    cityVersion: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    idempotencyKey: z.string().regex(/^[A-Za-z0-9._:-]{8,128}$/),
  })
  .strict()
/** POST /api/port/request: departs the waiting Cargo_Ship and requests a replacement (arrives one wait later). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(RequestSchema, async (_req, body) => {
      try {
        const r = await requestCargoShip({
          accountId: ctx.accountId,
          cityVersion: body.cityVersion,
          idempotencyKey: body.idempotencyKey,
          requestHash: hashRequest({ op: "port_request_ship" }),
        })
        return portOutcomeResponse(r, ctx.requestId, ctx.accountId)
      } catch (err) {
        if (isDatabaseUnavailable(err)) throw err
        logRejection(ctx.requestId, ctx.accountId, "port_request_ship_not_applied")
        return errorResponse(503, ERROR_CODES.databaseUnavailable)
      }
    })(req, ctx)
  }),
)
