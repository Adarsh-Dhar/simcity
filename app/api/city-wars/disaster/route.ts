import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { isDatabaseUnavailable, withDatabaseGuard } from "@/lib/server/availability"
import { playDisasterCard } from "@/lib/server/cityWars"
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
    cardId: z.string().min(1).max(64),
    targetAccountId: z.uuid(),
  })
  .strict()
/** POST /api/city-wars/disaster: plays an owned Disaster_Card on a rival member (Req 8.2, 8.3). */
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
        const r = await playDisasterCard({ ...content, accountId: ctx.accountId, idempotencyKey: key.key, requestHash: hashRequest(content) })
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
