import { reddit } from "@devvit/web/server"
import { withDatabaseGuard } from "@/lib/server/availability"
import "@/lib/server/auth"
import { cityMeta } from "@/lib/server/cities"
import { ensureCommunityCity, ensurePlayer, isModerator, loadMe, safeSubredditName } from "@/lib/server/community"
import { errorResponse, okResponse, withAuth } from "@/lib/server/http"
import { loadSettledCity } from "@/lib/server/pipeline"
import { COMMUNITY_CITY_ID } from "@/lib/shared/community"
import { ERROR_CODES } from "@/lib/shared/errorCodes"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/community/city: the ONE shared city, settled to Server_Time, plus the caller's player.
 * `?sinceVersion=N` makes polling cheap: when nothing has been committed since N the response is
 * `{ ok: true, unchanged: true }` without loading or sending the city document.
 */
export const GET = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    const username = (await reddit.getCurrentUsername().catch(() => undefined)) ?? ctx.accountId
    const now = Date.now()
    await ensureCommunityCity(now)
    const player = await ensurePlayer(ctx.accountId, username, now)
    const mod = await isModerator(ctx.accountId, player.username)

    const since = new URL(req.url).searchParams.get("sinceVersion")
    if (since !== null) {
      const meta = await cityMeta(COMMUNITY_CITY_ID)
      const known = Number(since)
      if (meta && Number.isInteger(known) && meta.version === known) {
        return okResponse(
          { unchanged: true, cityVersion: meta.version, serverTime: now, subredditName: safeSubredditName(), me: await loadMe(player, mod, now) },
          { headers: { "Cache-Control": "no-store" } },
        )
      }
    }

    const r = await loadSettledCity(COMMUNITY_CITY_ID)
    if (!r.ok) {
      return r.error === ERROR_CODES.newerVersion
        ? errorResponse(409, ERROR_CODES.newerVersion)
        : errorResponse(404, ERROR_CODES.notFound)
    }
    return okResponse(
      { city: r.city, cityVersion: r.cityVersion, serverTime: r.serverTime, username: player.username, subredditName: safeSubredditName(), me: await loadMe(player, mod, now) },
      { headers: { "Cache-Control": "no-store" } },
    )
  }),
)
