import { reddit } from "@devvit/web/server"
import { z } from "zod"
import { withDatabaseGuard } from "@/lib/server/availability"
import { checkCsrf } from "@/lib/server/auth"
import { ensureCommunityCity, ensurePlayer, isModerator } from "@/lib/server/community"
import { errorResponse, logRejection, okResponse, withAuth, withValidation } from "@/lib/server/http"
import { applyModAction, getAuditLog } from "@/lib/server/reputation"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
import { COMMUNITY_RANKS } from "@/lib/shared/reputation"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const playerId = z.string().min(1).max(64)
const BodySchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("appoint_steward"), playerId }),
  z.strictObject({ action: z.literal("revoke_steward"), playerId }),
  z.strictObject({ action: z.literal("set_rank"), playerId, rank: z.enum(COMMUNITY_RANKS).nullable() }),
  z.strictObject({ action: z.literal("freeze"), playerId, frozen: z.boolean() }),
])

async function requireModerator(accountId: string) {
  const username = (await reddit.getCurrentUsername().catch(() => undefined)) ?? accountId
  await ensureCommunityCity()
  await ensurePlayer(accountId, username)
  return (await isModerator(accountId, username)) ? username : null
}

/** GET /api/community/mod: the moderator audit log (moderators only). */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx) => {
    if (!(await requireModerator(ctx.accountId))) return errorResponse(403, ERROR_CODES.forbidden)
    return okResponse({ audit: await getAuditLog(100) }, { headers: { "Cache-Control": "no-store" } })
  }),
)

/** POST /api/community/mod: appoint/revoke Stewards, override or freeze a rank (moderators only, audit-logged). */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!checkCsrf(req)) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbiddenOrigin)
      return errorResponse(403, ERROR_CODES.forbiddenOrigin)
    }
    const actor = await requireModerator(ctx.accountId)
    if (!actor) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbidden)
      return errorResponse(403, ERROR_CODES.forbidden)
    }
    return withValidation(BodySchema, async (_req, body) => {
      const result = await applyModAction(ctx.accountId, actor, body)
      if (!result.ok) return errorResponse(404, ERROR_CODES.notFound)
      return okResponse({ rank: result.rep.rank, stewardAppointed: result.rep.stewardAppointed === true, frozen: result.rep.frozen === true })
    })(req, ctx)
  }),
)
