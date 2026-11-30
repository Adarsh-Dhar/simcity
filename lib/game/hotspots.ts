// Hot_Spot upgrades and placement (buildit-mechanics-parity-rebuild Req 16.1 to 16.6).
// A Hot_Spot is raised one level at a time with the Regional_Currency of its nativeRegion.
import { duplicateAction, withIdempotencyKey } from "./engine"
import {
  HOT_SPOT_PLACEMENT_RULE,
  HOT_SPOT_ROSTER,
  HOT_SPOT_UPGRADE_COST_2X3_BY_LEVEL,
  HOT_SPOT_UPGRADE_COST_BY_LEVEL,
  HOT_SPOT_UPGRADE_POPULATION,
  isHotSpotType,
  type HotSpotPlacementRule,
} from "./hotspots.catalogue"
import { RETIRED_REGION_MAP } from "./regions.catalogue"
import { regionPopulation } from "./regions"
import { specializationFor } from "./specializations"
import { debitRegionalCurrency } from "./store"
import type { ActionResult, CityState, PlacementError } from "./types"

function fail(code: PlacementError["code"], message: string): ActionResult {
  return { ok: false, error: { code, message } }
}

/**
 * Regional_Currency cost to raise a Hot_Spot from `level` to `level + 1`; the last entry holds
 * past the table. `wide` selects the sourced 2x3/3x2 table (roster entries whose footprint is
 * not 2x2); every other Hot_Spot uses the 2x2 table.
 */
export function hotSpotUpgradeCost(level: number, wide = false): number {
  const t = wide ? HOT_SPOT_UPGRADE_COST_2X3_BY_LEVEL : HOT_SPOT_UPGRADE_COST_BY_LEVEL
  return t[Math.min(Math.max(1, Math.floor(level)), t.length) - 1]
}

/** Maps a legacy region id (`forest`) and an Official_Region id (`green_valley`) to one comparable id. */
function canonicalRegionId(id: string): string {
  return RETIRED_REGION_MAP[id] ?? id
}

/**
 * Pure placement predicate (Req 16.2). `regionId` is the Region the Hot_Spot is placed in; `undefined` means the
 * Capital City. Non-Hot_Spot types are always allowed. Under the sourced `any_region` rule every placement is
 * allowed; under `native_only` only the native region and nothing else is.
 */
export function hotSpotPlacementAllowed(
  buildingType: string,
  regionId: string | undefined,
  rule: HotSpotPlacementRule = HOT_SPOT_PLACEMENT_RULE,
): boolean {
  if (!isHotSpotType(buildingType)) return true
  if (rule === "any_region") return true
  const native = specializationFor(buildingType)?.def.nativeRegion
  if (!native || regionId === undefined) return false
  return canonicalRegionId(regionId) === canonicalRegionId(native)
}

/** Error text for a rejected Hot_Spot placement (Req 16.3). */
export function hotSpotPlacementError(): PlacementError {
  return { code: "invalid_state", message: "This Hot Spot is not allowed in this Region." }
}

/** Debit the native-region currency, raise the level by exactly 1, all or nothing (Req 16.4, 16.5). */
export function upgradeHotSpot(city: CityState, buildingId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  void now
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const building = city.buildings.find((b) => b.id === buildingId)
  if (!building) return fail("not_found", "Building not found.")
  if (!isHotSpotType(building.type)) return fail("invalid_state", "Only a Hot Spot can be upgraded.")
  const found = specializationFor(building.type)
  const { nativeRegion, maxLevel } = found?.def ?? {}
  if (!nativeRegion || !maxLevel) return fail("invalid_state", "This Hot Spot cannot be upgraded.")
  const level = Math.max(1, Math.floor(building.level))
  if (level >= maxLevel) return fail("max_level", "Maximum level reached: that Hot Spot cannot be upgraded further.")
  const entry = HOT_SPOT_ROSTER.find((h) => h.id === building.type)
  if (!entry) return fail("invalid_state", "Unknown Hot Spot.")
  const wide = entry.width * entry.height === 6
  const needPop = HOT_SPOT_UPGRADE_POPULATION[entry.specialization][level]
  const pop = regionPopulation(city, nativeRegion)
  if (needPop !== undefined && pop < needPop) {
    return fail("invalid_state", `Needs ${needPop} population in the native region.`)
  }
  const debited = debitRegionalCurrency(city, nativeRegion, hotSpotUpgradeCost(level, wide))
  if (!debited.ok) return { ok: false, error: debited.error }
  const state: CityState = {
    ...debited.state,
    buildings: debited.state.buildings.map((b) => (b.id === buildingId ? { ...b, level: level + 1 } : b)),
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}
