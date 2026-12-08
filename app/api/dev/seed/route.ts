import { MATERIAL_IDS } from "@/lib/game/config"
import { settle } from "@/lib/game/engine"
import type { CityState } from "@/lib/game/types"
import { withDatabaseGuard } from "@/lib/server/availability"
import { loadCity, commitCity } from "@/lib/server/cities"
import { ensureCommunityCity } from "@/lib/server/community"
import { errorResponse, okResponse, withAuth } from "@/lib/server/http"
import { COMMUNITY_CITY_ID } from "@/lib/shared/community"
import { ERROR_CODES } from "@/lib/shared/errorCodes"
import { z } from "zod"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const BodySchema = z.object({
  materialId: z.string(),
  quantity: z.number().int().min(1).max(1_000_000),
})

const MATERIAL_SET = new Set<string>(MATERIAL_IDS)

function localDevEnabled(): boolean {
  try {
    return typeof process !== "undefined" && !!process.env?.DEV_SUBREDDIT_ID
  } catch {
    return false
  }
}

/**
 * POST /api/dev/seed — local two-city testing only.
 *
 * Adds units of a material to the shared community warehouse so marketplace
 * listings have stock to escrow. Disabled unless DEV_SUBREDDIT_ID is set,
 * which only happens under scripts/dev-two-cities.sh; the Devvit playtest
 * bundle never defines it.
 */
export const POST = withDatabaseGuard(
  withAuth(async (req, ctx) => {
    if (!localDevEnabled()) return errorResponse(404, "not_found")
    const body = BodySchema.safeParse(await req.json().catch(() => null))
    if (!body.success) return errorResponse(400, "invalid_request")
    const { materialId, quantity } = body.data
    if (!MATERIAL_SET.has(materialId)) return errorResponse(400, ERROR_CODES.invalidRequest, { materialId: "invalid_material" })

    await ensureCommunityCity()
    for (let attempt = 0; attempt < 5; attempt++) {
      const loaded = await loadCity(COMMUNITY_CITY_ID)
      if (!loaded.ok) return errorResponse(500, ERROR_CODES.databaseUnavailable)
      const now = Date.now()
      const before = settle(loaded.city.state, now).state
      const inventory = { ...(before.inventory ?? {}) } as CityState["inventory"]
      inventory[materialId as keyof typeof inventory] =
        ((inventory as Record<string, number>)[materialId] ?? 0) + quantity
      const next: CityState = { ...before, inventory }
      const committed = await commitCity(COMMUNITY_CITY_ID, next, loaded.city.version, {
        lastSettledAt: new Date(now),
      })
      if (committed.ok) {
        return okResponse({ ok: true, materialId, quantity, inventory: committed.city.state.inventory })
      }
      if (committed.error !== "version_conflict") return errorResponse(500, ERROR_CODES.databaseUnavailable)
    }
    return errorResponse(503, ERROR_CODES.rateLimited)
  }),
)
