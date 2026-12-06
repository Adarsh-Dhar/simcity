import { reddit } from "@devvit/web/server"
import { z } from "zod"
import { withDatabaseGuard } from "@/lib/server/availability"
import "@/lib/server/auth"
import { ensureCommunityCity, ensurePlayer, isModerator, loadMe, setPlayerRole } from "@/lib/server/community"
import { errorResponse, okResponse, withAuth, withValidation } from "@/lib/server/http"
import { COMMUNITY_ROLES } from "@/lib/shared/community"
import { ERROR_CODES } from "@/lib/shared/errorCodes"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/community/me: the caller's wallet, work orders, role and stats. */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx) => {
    const username = (await reddit.getCurrentUsername().catch(() => undefined)) ?? ctx.accountId
    const now = Date.now()
    await ensureCommunityCity(now)
    const player = await ensurePlayer(ctx.accountId, username, now)
    return okResponse({ me: await loadMe(player, await isModerator(ctx.accountId, player.username), now) }, { headers: { "Cache-Control": "no-store" } })
  }),
)

const RoleBody = z.strictObject({ role: z.enum(COMMUNITY_ROLES) })

/** POST /api/community/me: choose a role (a specialisation, not a permission). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) =>
    withValidation(RoleBody, async (_req, body) => {
      const username = (await reddit.getCurrentUsername().catch(() => undefined)) ?? ctx.accountId
      const now = Date.now()
      await ensureCommunityCity(now)
      await ensurePlayer(ctx.accountId, username, now)
      const updated = await setPlayerRole(ctx.accountId, body.role)
      if (!updated) return errorResponse(404, ERROR_CODES.notFound)
      return okResponse({ me: await loadMe(updated, await isModerator(ctx.accountId, updated.username), now) })
    })(req, ctx),
  ),
)
