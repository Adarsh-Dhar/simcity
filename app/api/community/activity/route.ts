import { reddit } from "@devvit/web/server"
import { withDatabaseGuard } from "@/lib/server/availability"
import "@/lib/server/auth"
import { ensureCommunityCity, ensurePlayer, getPlayer } from "@/lib/server/community"
import { errorResponse, okResponse, withAuth } from "@/lib/server/http"
import { getActivityProfile } from "@/lib/server/reputation"
import { ERROR_CODES } from "@/lib/shared/errorCodes"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/community/activity: rank, points, progress toward the next rank and voting eligibility.
 * Defaults to the caller; `?playerId=t2_...` shows another player (rank and activity are public).
 */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const now = Date.now()
    const username = (await reddit.getCurrentUsername().catch(() => undefined)) ?? ctx.accountId
    await ensureCommunityCity(now)
    await ensurePlayer(ctx.accountId, username, now)
    const requested = new URL(req.url).searchParams.get("playerId")
    const playerId = requested && requested.length <= 64 ? requested : ctx.accountId
    if (playerId !== ctx.accountId && !(await getPlayer(playerId))) return errorResponse(404, ERROR_CODES.notFound)
    return okResponse({ profile: await getActivityProfile(playerId, now) }, { headers: { "Cache-Control": "no-store" } })
  }),
)
