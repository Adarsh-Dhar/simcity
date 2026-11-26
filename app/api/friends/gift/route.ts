import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { isDatabaseUnavailable, withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, logRejection, okResponse, withAuth, withValidation } from "@/lib/server/http"
import { giftFriend } from "@/lib/server/visits"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const GiftSchema = z.object({ accountId: z.uuid() }).strict()

/** POST /api/friends/gift: `{accountId}` gifts a Friend once per UTC day (Req 20.10, 20.11). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(GiftSchema, async (_req, body) => {
      try {
        const r = await giftFriend(ctx.accountId, body.accountId)
        if (!r.ok) {
          logRejection(ctx.requestId, ctx.accountId, r.error)
          return errorResponse(400, r.error)
        }
        return okResponse({ reward: r.reward, city: r.city, cityVersion: r.cityVersion, serverTime: r.serverTime })
      } catch (err) {
        if (isDatabaseUnavailable(err)) throw err
        // The transaction rolled back: no reward was credited.
        logRejection(ctx.requestId, ctx.accountId, "gift_not_applied")
        return errorResponse(503, ERROR_CODES.databaseUnavailable)
      }
    })(req, ctx)
  }),
)
