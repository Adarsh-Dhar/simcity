import { COMMUNITY_CITY_ID } from "../shared/community"
import { BUILDING_BY_ID, xpNeededForLevel } from "../game/config"
import { placeBuilding, settle, validPlacementTiles } from "../game/engine"
import type { CityState } from "../game/types"
import { commitCity, loadCity } from "./cities"
import { ERROR_CODES } from "../shared/errorCodes"

/**
 * Shared admin patch logic for the community city, used by both
 * POST /api/community/admin (in-app, moderator-gated) and the
 * /internal/admin/comment trigger (! commands from subreddit moderators).
 */

/** CityState keys that must never be overwritten by a patch. */
export const ADMIN_PATCH_DENYLIST = new Set(["id"])

export interface AdminPatchResult {
  ok: boolean
  error?: string
  applied?: string[]
  cityVersion?: number
  level?: number
  xp?: number
  simoleons?: number
  cityCash?: number
  population?: number
  buildings?: number
}

function summary(state: CityState, cityVersion: number) {
  return {
    cityVersion,
    level: state.level,
    xp: state.xp,
    simoleons: state.simoleons,
    cityCash: state.cityCash,
    population: state.population,
    buildings: state.buildings.length,
  }
}

/** Validates patch keys against the denylist. Returns the offending keys, or null. */
export function adminPatchDeniedKeys(patch: Record<string, unknown>): string[] {
  return Object.keys(patch).filter((k) => ADMIN_PATCH_DENYLIST.has(k))
}

/**
 * Merges `patch` onto the community city's top-level state fields and commits
 * with optimistic version checking (one retry on a concurrent bump).
 */
export async function applyCommunityAdminPatch(patch: Record<string, unknown>): Promise<AdminPatchResult> {
  const entries = Object.entries(patch)
  if (!entries.length) return { ok: false, error: "empty_patch" }
  for (let attempt = 0; attempt < 2; attempt++) {
    const loaded = await loadCity(COMMUNITY_CITY_ID)
    if (!loaded.ok) return { ok: false, error: loaded.error }
    // Patching `level` without an explicit `xp` derives the XP bar from the
    // direction of the change (city.xp is progress within the current level):
    //   leveling up   → minimum XP required to reach the target level
    //   leveling down → maximum XP the target level can hold (one below the
    //                   next-level requirement, so it can't auto-level)
    let effective = entries
    if (typeof patch.level === "number" && patch.xp === undefined) {
      const target = patch.level
      const current = loaded.city.state.level
      const xp =
        target >= current
          ? xpNeededForLevel(target - 1)
          : Math.max(0, xpNeededForLevel(target) - 1)
      effective = [...entries.filter(([k]) => k !== "level"), ["level", target], ["xp", xp]]
    }
    const next = { ...loaded.city.state } as Record<string, unknown>
    for (const [k, v] of effective) next[k] = v
    const r = await commitCity(COMMUNITY_CITY_ID, next as unknown as CityState, loaded.city.version)
    if (r.ok) return { ok: true, applied: effective.map(([k]) => k), ...summary(r.city.state, r.city.version) }
    if (r.error !== ERROR_CODES.versionConflict) return { ok: false, error: r.error }
  }
  return { ok: false, error: ERROR_CODES.versionConflict }
}

export async function communityAdminSummary(): Promise<AdminPatchResult> {
  const loaded = await loadCity(COMMUNITY_CITY_ID)
  if (!loaded.ok) return { ok: false, error: loaded.error }
  return { ok: true, ...summary(loaded.city.state, loaded.city.version) }
}

/**
 * Admin placement: runs the real engine `placeBuilding` at the first valid
 * tile touching the road network, then marks the building finished instantly
 * (admin grant — skips build time). Cost is still paid from the city.
 */
export async function placeCommunityBuilding(type: string): Promise<AdminPatchResult> {
  if (!BUILDING_BY_ID.has(type)) return { ok: false, error: `unknown_building:${type}` }
  for (let attempt = 0; attempt < 2; attempt++) {
    const loaded = await loadCity(COMMUNITY_CITY_ID)
    if (!loaded.ok) return { ok: false, error: loaded.error }
    const now = Date.now()
    const settled = settle(loaded.city.state, now).state
    const candidates = validPlacementTiles(settled, type).slice(0, 500)
    let placed: CityState | null = null
    for (const t of candidates) {
      const r = placeBuilding(settled, { type, x: t.x, y: t.y, rotation: 0 }, now)
      if (r.ok) {
        placed = r.state
        break
      }
    }
    if (!placed) return { ok: false, error: candidates.length ? "placement_rejected" : "no_valid_spot" }
    const addedId = placed.buildings[placed.buildings.length - 1]?.id
    const next: CityState = {
      ...placed,
      buildings: placed.buildings.map((b) =>
        b.id === addedId ? { ...b, status: "active", endsAt: null } : b,
      ),
    }
    const c = await commitCity(COMMUNITY_CITY_ID, next, loaded.city.version)
    if (c.ok) return { ok: true, applied: [`place:${type}`], ...summary(c.city.state, c.city.version) }
    if (c.error !== ERROR_CODES.versionConflict) return { ok: false, error: c.error }
  }
  return { ok: false, error: ERROR_CODES.versionConflict }
}
