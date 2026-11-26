import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { isDatabaseUnavailable, withDatabaseGuard } from "@/lib/server/availability"
import { attackMonster } from "@/lib/server/cityWars"
import { combatBaseShape, combatFailureResponse } from "@/lib/server/cityWarsHttp"
import { resolveIdempotencyKey } from "@/lib/server/contractsHttp"
import { errorResponse, logRejection, okResponse, withAuth, withValidation } from "@/lib/server/http"
import { hashRequest } from "@/lib/server/idempotency"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z
  .object({
    ...combatBaseShape,
    actionId: z.string().min(1).max(64),
  })
  .strict()
/** POST /api/city-wars/monster/attack: defence action against the round's monster (Req 9.2, 9.4). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(Schema, async (_req, body) => {
      const key = resolveIdempotencyKey(req, body.idempotencyKey)
      if (!key.ok) return errorResponse(400, ERROR_CODES.invalidRequest, key.fields)
      if (!key.key) return errorResponse(400, ERROR_CODES.invalidRequest, { idempotencyKey: "required" })
      const { idempotencyKey: _k, ...content } = body
      try {
        const r = await attackMonster({ ...content, accountId: ctx.accountId, idempotencyKey: key.key, requestHash: hashRequest(content) })
        if (!r.ok) return combatFailureResponse(ctx, r)
        return okResponse(r)
      } catch (err) {
        if (isDatabaseUnavailable(err)) throw err
        logRejection(ctx.requestId, ctx.accountId, "city_war_combat_not_applied")
        return errorResponse(503, ERROR_CODES.databaseUnavailable)
      }
    })(req, ctx)
  }),
)
