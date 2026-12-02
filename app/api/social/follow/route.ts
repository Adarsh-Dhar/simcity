import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, logRejection, okResponse, withAuth, withValidation } from "@/lib/server/http"
import { setFollow } from "@/lib/server/social"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const Schema = z.object({ accountId: z.uuid(), follow: z.boolean() }).strict()

/** POST /api/social/follow: `{accountId, follow}` follows or unfollows a mayor. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(Schema, async (_req, body) => {
      const r = await setFollow(ctx.accountId, body.accountId, body.follow)
      if (!r.ok) {
        logRejection(ctx.requestId, ctx.accountId, r.error)
        return errorResponse(r.error === ERROR_CODES.notFound ? 404 : 400, r.error)
      }
      return okResponse({ following: r.following })
    })(req, ctx)
  }),
)
