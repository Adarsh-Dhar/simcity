// Hot_Spot upgrades (buildit-parity-gap-closure Req 10.8 to 10.13).
// A Hot_Spot is raised one level at a time with the Regional_Currency of its nativeRegion.
import { duplicateAction, withIdempotencyKey } from "./engine"
import { specializationFor } from "./specializations"
import { debitRegionalCurrency } from "./store"
import { HOT_SPOT_UPGRADE_COSTS } from "./tuning"
import type { ActionResult, CityState, PlacementError } from "./types"

function fail(code: PlacementError["code"], message: string): ActionResult {
  return { ok: false, error: { code, message } }
}

/** Regional_Currency cost to raise a Hot_Spot from `level` to `level + 1`; the last entry holds past the table. */
export function hotSpotUpgradeCost(level: number): number {
  const i = Math.min(Math.max(1, Math.floor(level)), HOT_SPOT_UPGRADE_COSTS.length) - 1
  return HOT_SPOT_UPGRADE_COSTS[i]
}

export function upgradeHotSpot(city: CityState, buildingId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  void now
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const building = city.buildings.find((b) => b.id === buildingId)
  if (!building) return fail("not_found", "Building not found.")
  const found = specializationFor(building.type)
  if (!found || found.spec.id !== "hot_spots") return fail("invalid_state", "Only a Hot Spot can be upgraded.")
  const { nativeRegion, maxLevel } = found.def
  if (!nativeRegion || !maxLevel) return fail("invalid_state", "This Hot Spot cannot be upgraded.")
  const level = Math.max(1, Math.floor(building.level))
  if (level >= maxLevel) return fail("invalid_state", "That Hot Spot is already at the maximum level.")
  const debited = debitRegionalCurrency(city, nativeRegion, hotSpotUpgradeCost(level))
  if (!debited.ok) return { ok: false, error: debited.error }
  const state: CityState = {
    ...debited.state,
    buildings: debited.state.buildings.map((b) => (b.id === buildingId ? { ...b, level: level + 1 } : b)),
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}
