import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { isDatabaseUnavailable, withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, logRejection, withAuth, withValidation } from "@/lib/server/http"
import { hashRequest } from "@/lib/server/idempotency"
import { loadCargoCrate } from "@/lib/server/port"
import { portOutcomeResponse } from "@/lib/server/portHttp"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const LoadSchema = z
  .object({
    crateId: z.string().uuid(),
    cityVersion: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    idempotencyKey: z.string().regex(/^[A-Za-z0-9._:-]{8,128}$/),
  })
  .strict()
/** POST /api/port/load: loads one Crate onto the Cargo_Ship (Req 13.4, 13.5, 13.6, 13.9). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(LoadSchema, async (_req, body) => {
      try {
        const r = await loadCargoCrate({
          accountId: ctx.accountId,
          crateId: body.crateId,
          cityVersion: body.cityVersion,
          idempotencyKey: body.idempotencyKey,
          requestHash: hashRequest({ op: "port_load", crateId: body.crateId }),
        })
        return portOutcomeResponse(r, ctx.requestId, ctx.accountId)
      } catch (err) {
        if (isDatabaseUnavailable(err)) throw err
        logRejection(ctx.requestId, ctx.accountId, "port_load_not_applied")
        return errorResponse(503, ERROR_CODES.databaseUnavailable)
      }
    })(req, ctx)
  }),
)
