import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, logRejection, okResponse, withAuth, withValidation } from "@/lib/server/http"
import { changeRegion } from "@/lib/server/regions"
import { ERROR_CODES } from "@/lib/shared/errorCodes"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const ChangeSchema = z.object({ regionId: z.uuid() }).strict()

/** POST /api/region/change: moves the City to another Region (Req 19.6, 19.7). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(ChangeSchema, async (_req, body) => {
      const serverTime = Date.now()
      const r = await changeRegion(ctx.accountId, body.regionId, serverTime)
      if (!r.ok) {
        logRejection(ctx.requestId, ctx.accountId, r.error)
        const status = r.error === ERROR_CODES.notFound ? 404 : r.error === ERROR_CODES.invalidRequest ? 400 : 409
        return errorResponse(status, r.error, r.fields)
      }
      return okResponse({ regionId: r.regionId, changedAt: r.changedAt, serverTime })
    })(req, ctx)
  }),
)
