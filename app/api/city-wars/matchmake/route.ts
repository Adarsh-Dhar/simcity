import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { cancelMatchmaking, getCityWar, isSearching, joinMatchmaking, sweepCityWars } from "@/lib/server/cityWars"
import { competitionFailureResponse } from "@/lib/server/competitionsHttp"
import { errorResponse, logRejection, okResponse, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const EmptySchema = z.object({}).strict()

/**
 * POST /api/city-wars/matchmake: a Club leader puts the Club into the matching
 * pool (rejected below the member minimum or while in an active round), then
 * the sweep runs and the caller's round is returned; `war` is null and
 * `searching` true until the Club is paired (Req 6.2-6.6, 30.1, 30.2).
 */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(EmptySchema, async () => {
      const joined = await joinMatchmaking(ctx.accountId)
      if (!joined.ok) return competitionFailureResponse(ctx, joined)
      await sweepCityWars()
      const r = await getCityWar(ctx.accountId)
      if (!r.ok) return competitionFailureResponse(ctx, r)
      return okResponse({ war: r.war, searching: await isSearching(ctx.accountId), serverTime: r.serverTime })
    })(req, ctx)
  }),
)

/** DELETE /api/city-wars/matchmake: removes the caller's Club from the matching pool (Req 6.7). */
export const DELETE = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const r = await cancelMatchmaking(ctx.accountId)
    if (!r.ok) return competitionFailureResponse(ctx, r)
    return okResponse({})
  }),
)
