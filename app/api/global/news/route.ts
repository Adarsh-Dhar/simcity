import { withDatabaseGuard } from "@/lib/server/availability"
import { globalNews } from "@/lib/server/globalCompetitions"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/news?limit=: world news feed (seasons, winners, events). */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const limit = Number(new URL(req.url).searchParams.get("limit")) || undefined
    return globalResponse(ctx, await globalNews(limit))
  }),
)
