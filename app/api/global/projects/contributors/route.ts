import { withDatabaseGuard } from "@/lib/server/availability"
import { globalContributorBoard } from "@/lib/server/globalProjects"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/projects/contributors?limit=: cross-project contributor board (public). */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const limit = Number(new URL(req.url).searchParams.get("limit")) || undefined
    return globalResponse(ctx, await globalContributorBoard(limit))
  }),
)
