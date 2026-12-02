import { z } from "zod"
import { LINK_KINDS } from "@/lib/game/regionLinks"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, logRejection, okResponse, withAuth, withValidation } from "@/lib/server/http"
import { buildLink, listRegionLinks, removeLink } from "@/lib/server/regionLinks"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const PostSchema = z.object({ targetCityId: z.uuid(), kind: z.enum(LINK_KINDS).nullable() }).strict()

const statusFor = (error: string): number => (error === ERROR_CODES.notFound ? 404 : error === ERROR_CODES.versionConflict ? 409 : error === ERROR_CODES.insufficientFunds ? 402 : 400)

/** GET /api/region/links: every link in the caller's Region plus costs and free slots. */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx) => {
    const r = await listRegionLinks(ctx.accountId)
    if (!r.ok) return errorResponse(statusFor(r.error), r.error)
    const { ok: _ok, ...links } = r
    return okResponse({ links }, { headers: { "Cache-Control": "no-store" } })
  }),
)

/** POST /api/region/links: `{targetCityId, kind}` builds (or upgrades) a link; `kind: null` removes it. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(PostSchema, async (_req, body) => {
      const r = body.kind === null ? await removeLink(ctx.accountId, body.targetCityId) : await buildLink(ctx.accountId, body.targetCityId, body.kind)
      if (!r.ok) {
        logRejection(ctx.requestId, ctx.accountId, r.error)
        return errorResponse(statusFor(r.error), r.error, r.fields)
      }
      return okResponse("cost" in r ? { cost: r.cost } : { removed: r.removed })
    })(req, ctx)
  }),
)
