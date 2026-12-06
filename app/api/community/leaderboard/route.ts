import { withDatabaseGuard } from "@/lib/server/availability"
import "@/lib/server/auth"
import { errorResponse, okResponse, withAuth } from "@/lib/server/http"
import { getLeaderboard } from "@/lib/server/reputation"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
import { LEADERBOARD_BOARDS, type LeaderboardBoard } from "@/lib/shared/reputation"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/community/leaderboard?board=30d|week|all|newcomers&limit=20: ranked by verified activity score. */
export const GET = withDatabaseGuard(
  withAuth(async (req) => {
    const url = new URL(req.url)
    const board = (url.searchParams.get("board") ?? "30d") as LeaderboardBoard
    if (!LEADERBOARD_BOARDS.includes(board)) return errorResponse(400, ERROR_CODES.invalidRequest)
    const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit")) || 20))
    return okResponse({ board, rows: await getLeaderboard(board, limit) }, { headers: { "Cache-Control": "no-store" } })
  }),
)
