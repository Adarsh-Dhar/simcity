import { z } from "zod"
import { checkCsrf } from "@/lib/server/auth"
import { isDatabaseUnavailable, withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, logRejection, okResponse, withAuth, withValidation } from "@/lib/server/http"
import { contribute } from "@/lib/server/projects"
import { ERROR_CODES } from "@/lib/shared/errorCodes"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const BodySchema = z.object({ itemId: z.string().min(1).max(64), quantity: z.number() }).strict()

/** POST /api/region/projects/:id/contribute: moves Inventory items into a project (Req 22.2-22.4). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const id = new URL(req.url).pathname.split("/").slice(-2)[0]
    if (!z.uuid().safeParse(id).success) return errorResponse(404, ERROR_CODES.notFound)
    return withValidation(BodySchema, async (_req, body) => {
      try {
        const r = await contribute({ accountId: ctx.accountId, projectId: id, ...body })
        if (!r.ok) {
          logRejection(ctx.requestId, ctx.accountId, r.error)
          return errorResponse(r.error === ERROR_CODES.notFound ? 404 : 400, r.error, r.fields)
        }
        return okResponse({
          accepted: r.accepted,
          completed: r.completed,
          project: r.project,
          city: r.city,
          cityVersion: r.cityVersion,
          serverTime: r.serverTime,
        })
      } catch (err) {
        if (isDatabaseUnavailable(err)) throw err
        logRejection(ctx.requestId, ctx.accountId, "project_not_applied")
        return errorResponse(503, ERROR_CODES.databaseUnavailable)
      }
    })(req, ctx)
  }),
)
