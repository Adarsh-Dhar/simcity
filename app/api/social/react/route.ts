import { z } from "zod"
import { REACTION_KINDS } from "@/lib/game/social"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, logRejection, okResponse, withAuth, withValidation } from "@/lib/server/http"
import { setReaction } from "@/lib/server/social"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z.object({ cityId: z.uuid(), kind: z.enum(REACTION_KINDS).nullable() }).strict()

/** POST /api/social/react: `{cityId, kind}` sets the caller's reaction to a city; `kind: null` removes it. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(Schema, async (_req, body) => {
      const r = await setReaction(ctx.accountId, body.cityId, body.kind)
      if (!r.ok) {
        logRejection(ctx.requestId, ctx.accountId, r.error)
        return errorResponse(r.error === ERROR_CODES.notFound ? 404 : 400, r.error)
      }
      return okResponse({ reactions: r.reactions, ownReaction: r.ownReaction })
    })(req, ctx)
  }),
)
