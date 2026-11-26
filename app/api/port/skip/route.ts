import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { isDatabaseUnavailable, withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { hashRequest } from "@/lib/server/idempotency"
import { skipCargoWait } from "@/lib/server/port"
import { portOutcomeResponse } from "@/lib/server/portHttp"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const SkipSchema = z
  .object({
    cityVersion: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    idempotencyKey: z.string().regex(/^[A-Za-z0-9._:-]{8,128}$/),
  })
  .strict()
/** POST /api/port/skip: pays City_Cash to skip the wait for the next Cargo_Ship (Req 13.8). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(SkipSchema, async (_req, body) => {
      try {
        const r = await skipCargoWait({
          accountId: ctx.accountId,
          cityVersion: body.cityVersion,
          idempotencyKey: body.idempotencyKey,
          requestHash: hashRequest({ op: "port_skip" }),
        })
        return portOutcomeResponse(r, ctx.requestId, ctx.accountId)
      } catch (err) {
        if (isDatabaseUnavailable(err)) throw err
        logRejection(ctx.requestId, ctx.accountId, "port_skip_not_applied")
        return errorResponse(503, ERROR_CODES.databaseUnavailable)
      }
    })(req, ctx)
  }),
)
