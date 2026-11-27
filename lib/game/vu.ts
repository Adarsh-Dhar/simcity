// Vu Tower: launch disasters and upgrade the tower (buildit-parity-gap-closure Req 7.7-7.18).
//
// Launched disasters reuse the `BuildingDamage` shape from disasters.ts, so a
// damaged building is restored through the existing `repairBuilding` flow.
import { duplicateAction, defFor, spendSpecialItem, withIdempotencyKey } from "./engine"
import { repairCostFor, withinDisaster } from "./disasters"
import { VU_TOWER } from "./tuning"
import type { ActionResult, Building, BuildingDamage, CityState, PlacementError, SpecialItemId, VuState } from "./types"

export type VuDisasterType = keyof typeof VU_TOWER.disasters

function fail(code: PlacementError["code"], message: string): ActionResult {
  return { ok: false, error: { code, message } }
}

/** Current Vu state; a city that never used the tower is at level 1 with no points. */
export function vuStateOf(city: Pick<CityState, "vu">): VuState {
  return city.vu ?? { points: 0, level: 1 }
}

/** Vu_Points needed to go from `level` to `level + 1`, or null at max level. */
export function vuUpgradeCost(level: number): number | null {
  if (level >= VU_TOWER.maxLevel) return null
  return VU_TOWER.upgradeCostByLevel[Math.max(1, Math.floor(level)) - 1] ?? null
}

/**
 * Launches a Vu disaster at tile (x, y). Checks in order: tower exists
 * (`invalid_state`), cooldown (`invalid_state`), tower level (`locked`), items
 * (`unaffordable`, nothing consumed).
 */
export function launchVuDisaster(
  city: CityState,
  disasterType: VuDisasterType,
  x: number,
  y: number,
  now = Date.now(),
  idempotencyKey?: string,
): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const spec = VU_TOWER.disasters[disasterType]
  if (!spec) return fail("invalid_state", "Unknown Vu disaster.")
  if (!Number.isFinite(x) || !Number.isFinite(y)) return fail("invalid_state", "Invalid target tile.")
  if (!city.buildings.some((b) => b.type === VU_TOWER.buildingId)) return fail("invalid_state", "Build a Vu Tower first.")
  const vu = vuStateOf(city)
  if (vu.lastLaunchAt !== undefined && now - vu.lastLaunchAt < VU_TOWER.cooldownMs) {
    return fail("invalid_state", "The Vu Tower is still cooling down.")
  }
  if (vu.level < spec.requiredLevel) return fail("locked", `Requires Vu Tower level ${spec.requiredLevel}.`)

  const needs = Object.entries(spec.items) as [SpecialItemId, number][]
  const missing: Partial<Record<SpecialItemId, number>> = {}
  for (const [id, qty] of needs) {
    const short = qty - (city.specialItems[id] ?? 0)
    if (short > 0) missing[id] = short
  }
  if (Object.keys(missing).length > 0) {
    return { ok: false, error: { code: "unaffordable", message: "Not enough Vu items.", missing } }
  }

  let state = city
  for (const [id, qty] of needs) {
    const spent = spendSpecialItem(state, id, qty, `Launch ${disasterType}`, now, idempotencyKey)
    if (!spent.ok) return { ok: false, error: spent.error }
    state = spent.state
  }

  const event = { x, y, radius: spec.radius }
  let newlyDamaged = 0
  const buildings = state.buildings.map((b): Building => {
    if (b.damage || b.type === VU_TOWER.buildingId || defFor(b)?.category === "road" || !withinDisaster(b, event)) return b
    newlyDamaged++
    const damage: BuildingDamage = { disasterId: `${disasterType}-${now}`, repairCost: repairCostFor(b.type) }
    return { ...b, damage }
  })
  const next: CityState = {
    ...state,
    buildings,
    vu: { ...vu, points: vu.points + spec.basePoints + spec.pointsPerBuilding * newlyDamaged, lastLaunchAt: now },
  }
  return { ok: true, state: withIdempotencyKey(next, idempotencyKey) }
}

/** Spends Vu_Points to raise the tower one level, unlocking the next disaster type. */
export function upgradeVuTower(city: CityState, _now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  if (!city.buildings.some((b) => b.type === VU_TOWER.buildingId)) return fail("invalid_state", "Build a Vu Tower first.")
  const vu = vuStateOf(city)
  const cost = vuUpgradeCost(vu.level)
  if (cost === null) return fail("invalid_state", "The Vu Tower is at its maximum level.")
  if (vu.points < cost) return fail("unaffordable", "Not enough Vu_Points.")
  const next: CityState = { ...city, vu: { ...vu, points: vu.points - cost, level: vu.level + 1 } }
  return { ok: true, state: withIdempotencyKey(next, idempotencyKey) }
}
