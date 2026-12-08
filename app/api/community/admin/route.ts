import { context, reddit } from "@devvit/web/server"
import { z } from "zod"
import { withDatabaseGuard } from "@/lib/server/availability"
import "@/lib/server/auth"
import { isModerator } from "@/lib/server/community"
import { adminPatchDeniedKeys, applyCommunityAdminPatch, communityAdminSummary, craftCommunityRecipe, finishCommunityConstruction, grantCommunityItems, placeCommunityBuilding } from "@/lib/server/communityAdmin"
import { errorResponse, logRejection, okResponse, withAuth, withValidation } from "@/lib/server/http"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
import { adminMode } from "@/lib/server/adminMode"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * POST/GET /api/community/admin — dev admin for the shared community city.
 *
 * Hard gates, in order:
 *  1. The app must be installed on r/simcity_test (context.subredditName).
 *  2. The caller must be a moderator of that subreddit.
 *
 * PATCH semantics: `patch` is merged onto the top-level CityState fields
 * (level, xp, simoleons, cityCash, buildings, inventory, ...). `id` cannot be
 * patched. The write goes through commitCity's optimistic version check.
 */

const ADMIN_SUBREDDIT = "simcity_test"

const BodySchema = z.strictObject({
  patch: z.record(z.string(), z.unknown()).optional(),
  /** Place a building id (e.g. "wind_turbine") at the first valid road-side tile. */
  place: z.string().optional(),
  /** Grant qty of a material/item ("all" = every storable) into city inventory. */
  give: z.object({ item: z.string(), qty: z.number().int().positive().max(100000) }).strict().optional(),
  /** Instantly produce qty runs of a recipe (inputs consumed, no timer/slots). */
  craft: z.object({ recipe: z.string(), qty: z.number().int().positive().max(1000).default(1) }).strict().optional(),
  /** Instantly complete all construction, upgrades, jobs and plan stages. */
  finish: z.literal(true).optional(),
})

async function requireAdmin(accountId: string): Promise<boolean> {
  if (!adminMode()) return false
  try {
    if (context.subredditName !== ADMIN_SUBREDDIT) return false
  } catch {
    return false
  }
  const username = (await reddit.getCurrentUsername().catch(() => undefined)) ?? accountId
  return isModerator(accountId, username)
}

/** GET /api/community/admin: current level and currencies of the shared city. */
export const GET = withDatabaseGuard(
  withAuth(async (_req, ctx) => {
    if (!(await requireAdmin(ctx.accountId))) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbidden)
      return errorResponse(403, ERROR_CODES.forbidden)
    }
    const r = await communityAdminSummary()
    if (!r.ok) return errorResponse(404, ERROR_CODES.notFound)
    return okResponse(r, { headers: { "Cache-Control": "no-store" } })
  }),
)

/** POST /api/community/admin: merge `patch` into the shared city's top-level state fields. */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!(await requireAdmin(ctx.accountId))) {
      logRejection(ctx.requestId, ctx.accountId, ERROR_CODES.forbidden)
      return errorResponse(403, ERROR_CODES.forbidden)
    }
    return withValidation(BodySchema, async (_req, body) => {
      if (body.place) {
        const r = await placeCommunityBuilding(body.place)
        if (!r.ok) return errorResponse(400, (r.error ?? ERROR_CODES.invalidRequest) as never)
        return okResponse(r, { headers: { "Cache-Control": "no-store" } })
      }
      if (body.give) {
        const r = await grantCommunityItems(body.give.item, body.give.qty)
        if (!r.ok) return errorResponse(400, (r.error ?? ERROR_CODES.invalidRequest) as never)
        return okResponse(r, { headers: { "Cache-Control": "no-store" } })
      }
      if (body.craft) {
        const r = await craftCommunityRecipe(body.craft.recipe, body.craft.qty)
        if (!r.ok) return errorResponse(400, (r.error ?? ERROR_CODES.invalidRequest) as never)
        return okResponse(r, { headers: { "Cache-Control": "no-store" } })
      }
      if (body.finish) {
        const r = await finishCommunityConstruction()
        if (!r.ok) return errorResponse(400, (r.error ?? ERROR_CODES.invalidRequest) as never)
        return okResponse(r, { headers: { "Cache-Control": "no-store" } })
      }
      const patch = body.patch ?? {}
      const denied = adminPatchDeniedKeys(patch)
      if (denied.length) {
        return errorResponse(400, ERROR_CODES.invalidRequest, { patch: `cannot set: ${denied.join(", ")}` })
      }
      if (!Object.keys(patch).length) {
        return errorResponse(400, ERROR_CODES.invalidRequest, { patch: "empty" })
      }
      const r = await applyCommunityAdminPatch(patch)
      if (!r.ok) return errorResponse(r.error === ERROR_CODES.notFound ? 404 : 409, (r.error ?? ERROR_CODES.invalidRequest) as never)
      return okResponse(r, { headers: { "Cache-Control": "no-store" } })
    })(req, ctx)
  }),
)
