import { withDatabaseGuard } from "@/lib/server/availability"
import "@/lib/server/auth"
import { getActivity, getContributionLeaderboard } from "@/lib/server/community"
import { okResponse, withAuth } from "@/lib/server/http"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/community/feed: recent activity (newest first) and the contribution leaderboard. */
export const GET = withDatabaseGuard(
  withAuth(async (req) => {
    const limit = Math.min(100, Math.max(1, Number(new URL(req.url).searchParams.get("limit")) || 50))
    const [activity, leaderboard] = await Promise.all([getActivity(limit), getContributionLeaderboard(20)])
    return okResponse({ activity, leaderboard }, { headers: { "Cache-Control": "no-store" } })
  }),
)
