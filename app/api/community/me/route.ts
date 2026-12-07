import { reddit } from "@devvit/web/server"
import { withDatabaseGuard } from "@/lib/server/availability"
import "@/lib/server/auth"
import { ensureCommunityCity, ensurePlayer, isModerator, loadMe } from "@/lib/server/community"
import { okResponse, withAuth } from "@/lib/server/http"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/community/me: the caller's wallet, work orders and stats. */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx) => {
    const username = (await reddit.getCurrentUsername().catch(() => undefined)) ?? ctx.accountId
    const now = Date.now()
    await ensureCommunityCity(now)
    const player = await ensurePlayer(ctx.accountId, username, now)
    return okResponse({ me: await loadMe(player, await isModerator(ctx.accountId, player.username), now) }, { headers: { "Cache-Control": "no-store" } })
  }),
)
