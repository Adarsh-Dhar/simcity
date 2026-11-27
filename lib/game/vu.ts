// Dr. Vu: launch disasters and upgrade the tower (buildit-mechanics-parity-rebuild Req 9.1-9.9, 9.12-9.14).
//
// Launched disasters reuse the `BuildingDamage` shape from disasters.ts, so a
// damaged building is restored through the existing `repairBuilding` flow.
import { addCurrency, addSpecialItem, duplicateAction, defFor, spendSpecialItem, withIdempotencyKey } from "./engine"
import { repairCostFor, withinDisaster } from "./disasters"
import { VU_TOWER } from "./tuning"
import { DISASTER_BY_ID, VU_MAX_LEVEL, VU_UPGRADE_POINTS, type RecoveryAction } from "./vu.catalogue"
import type { ActionResult, Building, BuildingDamage, CityState, PlacementError, SpecialItemId, VuState } from "./types"

/** Identifier of a `DISASTER_CATALOGUE` entry, e.g. `meteor_strike_1`. */
export type VuDisasterType = string

function fail(code: PlacementError["code"], message: string, extra: Partial<PlacementError> = {}): ActionResult {
  return { ok: false, error: { code, message, ...extra } }
}

/** Current Vu state; a city that never used the tower is at level 1 with no points. */
export function vuStateOf(city: Pick<CityState, "vu">): VuState {
  return city.vu ?? { points: 0, level: 1 }
}

/** Vu_Points needed to go from `level` to `level + 1`, or null at max level. */
export function vuUpgradeCost(level: number): number | null {
  if (level >= VU_MAX_LEVEL) return null
  return VU_UPGRADE_POINTS[Math.max(1, Math.floor(level)) - 1] ?? null
}

/** Milliseconds left on the cooldown of `disasterId` at `now` (0 when ready). */
export function vuCooldownRemainingMs(vu: VuState, disasterId: string, cooldownMs: number, now: number): number {
  const last = vu.cooldowns?.[disasterId]
  return last === undefined ? 0 : Math.max(0, cooldownMs - (now - last))
}

/** Buildings within `radius` of `center`: the single source of "affected" for damage and the radius invariant (Req 9.14). */
export function affectedBuildings(buildings: readonly Building[], center: { x: number; y: number }, radius: number): Building[] {
  return buildings.filter((b) => withinDisaster(b, { x: center.x, y: center.y, radius }))
}

/**
 * Launches a Vu disaster at tile (x, y). Checks in order: tower exists
 * (`invalid_state`), cooldown (`invalid_state`, `details.remainingSeconds`),
 * tower level (`locked`, `details.requiredLevel`/`currentLevel`), items
 * (`unaffordable`, `missing`; nothing consumed). Items, damage, cooldown,
 * Vu_Points and rewards are applied in one state transition.
 */
export function launchVuDisaster(
  city: CityState,
  disasterId: VuDisasterType,
  x: number,
  y: number,
  now = Date.now(),
  idempotencyKey?: string,
): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const spec = DISASTER_BY_ID.get(disasterId)
  if (!spec) return fail("invalid_state", "Unknown Vu disaster.")
  if (!Number.isFinite(x) || !Number.isFinite(y)) return fail("invalid_state", "Invalid target tile.")
  if (!city.buildings.some((b) => b.type === VU_TOWER.buildingId)) return fail("invalid_state", "Build a Vu Tower first.")
  const vu = vuStateOf(city)
  const remainingMs = vuCooldownRemainingMs(vu, disasterId, spec.cooldownMs, now)
  if (remainingMs > 0) {
    const remainingSeconds = Math.ceil(remainingMs / 1000)
    return fail("invalid_state", `This disaster is cooling down for ${remainingSeconds} s.`, { details: { remainingSeconds } })
  }
  if (vu.level < spec.requiredTowerLevel) {
    return fail("locked", `Requires Vu Tower level ${spec.requiredTowerLevel}.`, {
      details: { requiredLevel: spec.requiredTowerLevel, currentLevel: vu.level },
    })
  }

  const needs = Object.entries(spec.requiredItems) as [SpecialItemId, number][]
  const missing: Partial<Record<SpecialItemId, number>> = {}
  for (const [id, qty] of needs) {
    const short = qty - (city.specialItems[id] ?? 0)
    if (short > 0) missing[id] = short
  }
  if (Object.keys(missing).length > 0) return fail("unaffordable", "Not enough Vu items.", { missing })

  let state = city
  for (const [id, qty] of needs) {
    const spent = spendSpecialItem(state, id, qty, `Launch ${disasterId}`, now, idempotencyKey)
    if (!spent.ok) return { ok: false, error: spent.error }
    state = spent.state
  }

  const hit = new Set(affectedBuildings(state.buildings, { x, y }, spec.radius).map((b) => b.id))
  const buildings = state.buildings.map((b): Building => {
    if (!hit.has(b.id) || b.damage || b.type === VU_TOWER.buildingId || defFor(b)?.category === "road") return b
    const damage: BuildingDamage = {
      disasterId: `${disasterId}-${now}`,
      repairCost: repairCostFor(b.type),
      snapshot: b,
      recoveryActions: spec.recoveryLoop.map((a) => ({ ...a })),
      completedActionIds: [],
      recoveryRewardSimoleons: spec.recoveryReward.simoleons,
    }
    return { ...b, damage }
  })
  state = { ...state, buildings }
  for (const [id, qty] of Object.entries(spec.rewards.items) as [SpecialItemId, number][]) {
    state = addSpecialItem(state, id, qty, `Vu reward ${disasterId}`, now, idempotencyKey).state
  }
  const next: CityState = {
    ...state,
    vu: { ...vu, points: vu.points + spec.rewards.vuPoints, lastLaunchAt: now, cooldowns: { ...vu.cooldowns, [disasterId]: now } },
  }
  return { ok: true, state: withIdempotencyKey(next, idempotencyKey) }
}

/**
 * Completes one Recovery_Loop action on a Vu-damaged building (Req 9.10, 9.11).
 * Consumes the action's material. When the last action completes, the building is
 * restored to its stored pre-disaster snapshot and the recovery reward is credited
 * once. A rejected call leaves the city unchanged.
 */
export function completeRecoveryAction(
  city: CityState,
  buildingId: string,
  action: Pick<RecoveryAction, "id"> | string,
  now = Date.now(),
  idempotencyKey?: string,
): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const actionId = typeof action === "string" ? action : action.id
  const target = city.buildings.find((b) => b.id === buildingId)
  if (!target) return fail("not_found", "Building not found.")
  const damage = target.damage
  if (!damage?.snapshot || !damage.recoveryActions) return fail("invalid_state", "That building has no recovery to complete.")
  const step = damage.recoveryActions.find((a) => a.id === actionId)
  if (!step) return fail("invalid_state", "Unknown recovery action for this building.")
  const done = damage.completedActionIds ?? []
  if (done.includes(actionId)) return fail("invalid_state", "That recovery action is already complete.")
  const held = (city.inventory as Record<string, number | undefined>)[step.materialId] ?? 0
  if (held < step.quantity) {
    return fail("unaffordable", "Not enough materials.", { missing: { [step.materialId]: step.quantity - held } as never })
  }

  const completed = [...done, actionId]
  const finished = damage.recoveryActions.every((a) => completed.includes(a.id))
  let state: CityState = {
    ...city,
    inventory: { ...city.inventory, [step.materialId]: held - step.quantity },
    buildings: city.buildings.map((b) =>
      b.id !== buildingId ? b : finished ? damage.snapshot! : { ...b, damage: { ...damage, completedActionIds: completed } },
    ),
  }
  if (finished) state = addCurrency(state, "simoleons", damage.recoveryRewardSimoleons ?? 0, `Recovered ${target.type}`, now, idempotencyKey).state
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

/** Spends Vu_Points to raise the tower one level, unlocking the disasters of the new level (Req 9.8, 9.9). */
export function upgradeVuTower(city: CityState, _now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  if (!city.buildings.some((b) => b.type === VU_TOWER.buildingId)) return fail("invalid_state", "Build a Vu Tower first.")
  const vu = vuStateOf(city)
  const cost = vuUpgradeCost(vu.level)
  if (cost === null) return fail("invalid_state", "The Vu Tower is at its maximum level.", { details: { maxLevel: VU_MAX_LEVEL } })
  if (vu.points < cost) {
    return fail("unaffordable", "Not enough Vu_Points.", { details: { shortfall: cost - vu.points } })
  }
  const next: CityState = { ...city, vu: { ...vu, points: vu.points - cost, level: vu.level + 1 } }
  return { ok: true, state: withIdempotencyKey(next, idempotencyKey) }
}
