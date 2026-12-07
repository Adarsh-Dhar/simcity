import { withDatabaseGuard } from "@/lib/server/availability"
import { globalLeaderboard } from "@/lib/server/globalCompetitions"
import { globalResponse } from "@/lib/server/globalHttp"
import { withAuth } from "@/lib/server/http"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/global/leaderboard?category=&limit=&offset= (live provisional standings). */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const params = new URL(req.url).searchParams
    const query: Record<string, string> = {}
    for (const k of ["category", "limit", "offset"] as const) {
      const v = params.get(k)
      if (v) query[k] = v
    }
    return globalResponse(ctx, await globalLeaderboard(query))
  }),
)
