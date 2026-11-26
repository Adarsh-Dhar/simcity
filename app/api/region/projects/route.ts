import { withDatabaseGuard } from "@/lib/server/availability"
import { errorResponse, logRejection, okResponse, withAuth } from "@/lib/server/http"
import { listProjects } from "@/lib/server/projects"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/region/projects: active Regional_Projects of the Account's Region (Req 22.7). */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx) => {
    const r = await listProjects(ctx.accountId)
    if (!r.ok) {
      logRejection(ctx.requestId, ctx.accountId, r.error)
      return errorResponse(404, r.error, r.fields)
    }
    return okResponse({ projects: r.projects, serverTime: r.serverTime }, { headers: { "Cache-Control": "no-store" } })
  }),
)
