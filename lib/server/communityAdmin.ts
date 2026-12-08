import { COMMUNITY_CITY_ID } from "../shared/community"
import { BUILDING_BY_ID, ITEM_RECIPES, STORABLE_IDS, xpNeededForLevel } from "../game/config"
import type { ItemRecipe } from "../game/config"
import { placeBuilding, settle, storageFree, tryAddToInventory, validPlacementTiles } from "../game/engine"
import { themedOutputs } from "../game/themes"
import type { CityState, InventoryKey, StorableId } from "../game/types"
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

/**
 * Admin grant: adds `qty` of a storable item (`all` grants every material and
 * item) to the community city inventory. Goes through `tryAddToInventory`, so
 * unknown ids are rejected and Storage_Capacity is still enforced.
 */
export async function grantCommunityItems(item: string, qty: number): Promise<AdminPatchResult> {
  if (!Number.isInteger(qty) || qty < 1 || qty > 100000) return { ok: false, error: "invalid_quantity" }
  const ids: readonly StorableId[] = item === "all" ? STORABLE_IDS : [item as StorableId]
  for (let attempt = 0; attempt < 2; attempt++) {
    const loaded = await loadCity(COMMUNITY_CITY_ID)
    if (!loaded.ok) return { ok: false, error: loaded.error }
    const next = settle(loaded.city.state, Date.now()).state
    let granted = next
    for (const id of ids) {
      const r = tryAddToInventory(granted, id, qty)
      if (!r.ok) return { ok: false, error: `${id}:${r.error}` }
      granted = r.state
    }
    const c = await commitCity(COMMUNITY_CITY_ID, granted, loaded.city.version)
    if (c.ok) return { ok: true, applied: [`give:${item}x${qty}`], ...summary(c.city.state, c.city.version) }
    if (c.error !== ERROR_CODES.versionConflict) return { ok: false, error: c.error }
  }
  return { ok: false, error: ERROR_CODES.versionConflict }
}

/**
 * Admin craft: instantly produces `qty` runs of a recipe's outputs — no
 * timer, job slots, shop level or city-level gate. Inputs are still consumed
 * from the city inventory (grant them first with `give` if needed) and
 * Storage_Capacity is enforced.
 */
export async function craftCommunityRecipe(recipeId: string, qty: number): Promise<AdminPatchResult> {
  if (!Number.isInteger(qty) || qty < 1 || qty > 1000) return { ok: false, error: "invalid_quantity" }
  let recipe: ItemRecipe | undefined
  for (const def of Object.values(ITEM_RECIPES)) {
    const r = def.recipes.find((x) => x.id === recipeId)
    if (r) {
      recipe = r
      break
    }
  }
  if (!recipe) return { ok: false, error: `unknown_recipe:${recipeId}` }

  const inputs = (Object.entries(recipe.inputs) as [string, number][]).filter(([, q]) => q > 0)
  const consumedPerRun = inputs.reduce((n, [, q]) => n + q, 0)

  for (let attempt = 0; attempt < 2; attempt++) {
    const loaded = await loadCity(COMMUNITY_CITY_ID)
    if (!loaded.ok) return { ok: false, error: loaded.error }
    let state = settle(loaded.city.state, Date.now()).state
    const baseOutputs = themedOutputs(state, (recipe.outputs ?? { [recipe.output]: recipe.outputQty }) as Record<string, number>)
    const outputs = (Object.entries(baseOutputs) as [string, number][]).filter(([, q]) => q > 0) as [StorableId, number][]
    const produced = outputs.reduce((n, [, q]) => n + q * qty, 0)
    const consumed = consumedPerRun * qty
    for (const [id, q] of inputs) {
      const need = q * qty
      const have = state.inventory[id as InventoryKey] ?? 0
      if (have < need) return { ok: false, error: `insufficient_input:${id}:need ${need} have ${have}` }
    }
    if (produced > storageFree(state) + consumed) return { ok: false, error: "storage_full" }
    for (const [id, q] of inputs) {
      state = {
        ...state,
        inventory: { ...state.inventory, [id as InventoryKey]: (state.inventory[id as InventoryKey] ?? 0) - q * qty },
      }
    }
    for (const [id, q] of outputs) {
      const added = tryAddToInventory(state, id, q * qty)
      if (!added.ok) return { ok: false, error: `${id}:${added.error}` }
      state = added.state
    }
    const c = await commitCity(COMMUNITY_CITY_ID, state, loaded.city.version)
    if (c.ok) return { ok: true, applied: [`craft:${recipeId}x${qty}`], ...summary(c.city.state, c.city.version) }
    if (c.error !== ERROR_CODES.versionConflict) return { ok: false, error: c.error }
  }
  return { ok: false, error: ERROR_CODES.versionConflict }
}

/**
 * Admin fast-forward: instantly finishes everything time-gated on the
 * community city — construction, star upgrades, running production jobs
 * (marked ready to collect) and every remaining Building_Plan stage
 * (materials treated as delivered, timers expired). All progress goes
 * through the real `settle` so population, unlocks and tax stay consistent.
 */
export async function finishCommunityConstruction(): Promise<AdminPatchResult> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const loaded = await loadCity(COMMUNITY_CITY_ID)
    if (!loaded.ok) return { ok: false, error: loaded.error }
    const now = Date.now()
    let state = settle(loaded.city.state, now).state

    // Expire construction/upgrade timers and running jobs; settle promotes them.
    state = {
      ...state,
      buildings: state.buildings.map((b) => ({
        ...b,
        endsAt: b.endsAt !== null && b.endsAt > now ? now : b.endsAt,
        jobs: b.jobs.map((j) => (j.status === "running" && j.endsAt > now ? { ...j, endsAt: now } : j)),
      })),
    }
    state = settle(state, now).state

    // Complete plan stages one at a time: mark the stage's materials fully
    // delivered and its timer expired, then settle advances the plan.
    for (let guard = 0; guard < 32; guard++) {
      const pending = state.buildings.filter((b) => b.plan)
      if (!pending.length) break
      let progressed = false
      const buildings = state.buildings.map((b) => {
        const plan = b.plan
        const stage = plan?.stages[plan.stage - 1]
        if (!plan || !stage) return b
        progressed = true
        const delivered = { ...stage.delivered }
        for (const [m, req] of Object.entries(stage.materials)) {
          if ((req ?? 0) > 0) delivered[m as StorableId] = req
        }
        return {
          ...b,
          plan: {
            ...plan,
            stages: plan.stages.map((s, i) =>
              i === plan.stage - 1 ? { ...s, delivered, startedAt: now, endsAt: now, remainingMs: null } : s,
            ),
          },
        }
      })
      if (!progressed) break
      state = settle({ ...state, buildings }, now).state
    }

    const c = await commitCity(COMMUNITY_CITY_ID, state, loaded.city.version)
    if (c.ok) return { ok: true, applied: ["finish:construction"], ...summary(c.city.state, c.city.version) }
    if (c.error !== ERROR_CODES.versionConflict) return { ok: false, error: c.error }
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
