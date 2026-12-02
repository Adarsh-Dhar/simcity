import { z } from "zod"
import { SHOWCASE_CAPTION_MAX } from "@/lib/game/social"
import { checkCsrf } from "@/lib/server/auth"
import { withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, logRejection, okResponse, withAuth, withValidation } from "@/lib/server/http"
import { listShowcases, setShowcase } from "@/lib/server/social"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const PostSchema = z.object({ publish: z.boolean(), caption: z.string().max(SHOWCASE_CAPTION_MAX * 4).optional() }).strict()

/** GET /api/social/showcase?scope=region|all: published city showcases, most-reacted first. */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const raw = new URL(req.url).searchParams.get("scope") ?? "region"
    if (raw !== "region" && raw !== "all") return errorResponse(400, ERROR_CODES.invalidRequest, { scope: "invalid" })
    const showcases = await listShowcases(ctx.accountId, raw)
    return okResponse({ showcases }, { headers: { "Cache-Control": "no-store" } })
  }),
)

/** POST /api/social/showcase: `{publish, caption?}` publishes (or removes) the caller's own showcase. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    return withValidation(PostSchema, async (_req, body) => {
      const r = await setShowcase(ctx.accountId, body.publish, body.caption ?? "")
      if (!r.ok) {
        logRejection(ctx.requestId, ctx.accountId, r.error)
        return errorResponse(r.error === ERROR_CODES.notFound ? 404 : 400, r.error)
      }
      return okResponse({ published: r.published })
    })(req, ctx)
  }),
)
