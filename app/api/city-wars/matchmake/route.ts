import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { getCityWar, sweepCityWars } from "@/lib/server/cityWars"
import { competitionFailureResponse } from "@/lib/server/competitionsHttp"
import { errorResponse, logRejection, okResponse, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const EmptySchema = z.object({}).strict()

/**
 * POST /api/city-wars/matchmake: runs the sweep (settle due rounds, grant due
 * rewards, matchmaking for the current window, which runs at most once per
 * window) and returns the caller's round (Req 30.1, 30.2).
 */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(EmptySchema, async () => {
      await sweepCityWars()
      const r = await getCityWar(ctx.accountId)
      if (!r.ok) return competitionFailureResponse(ctx, r)
      return okResponse({ war: r.war, serverTime: r.serverTime })
    })(req, ctx)
  }),
)
