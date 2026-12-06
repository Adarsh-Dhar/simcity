// Disasters and repair (mayors-network-online Req 28.4-28.12).
//
// The schedule is a pure function of the Account id (the City id) and the time
// slot. A Disaster only flags buildings with `damage`; nothing else about a
// building changes (level, Specialization, jobs and queues stay as they were)
// and no building or Inventory item is removed. A damaged building is excluded
// from coverage, production and tax by the Engine, and paying its repair cost
// removes the flag, which restores the exact prior state.

import { BUILD_MARGIN, BUILDING_BY_ID, DISASTERS, GRID } from "./config"
import { computeConnected, defFor, duplicateAction, footprintTiles, spendCurrency, withIdempotencyKey } from "./engine"
import { randInt, rngFor } from "./rng"
import type { ActionResult, Building, BuildingDamage, CityState, PlacementError } from "./types"

export interface DisasterEvent {
  /** `disaster-<slot>`; unique per slot. */
  id: string
  slot: number
  /** Server_Time at which the Disaster occurs. */
  at: number
  /** Epicenter tile. */
  x: number
  y: number
  /** Inclusive radius in tiles. */
  radius: number
}

// ---------------------------------------------------------------------------
// deterministic schedule (Req 28.4)

/** Disaster time slot containing Server_Time `at`. */
export function disasterSlot(at: number): number {
  return Math.floor(at / DISASTERS.slotMs)
}

/**
 * The Disaster scheduled in `slot` for this Account, or null. Pure: the same
 * Account id and slot always give the same occurrence, location, radius and time.
 */
export function disasterForSlot(accountId: string, slot: number): DisasterEvent | null {
  const rng = rngFor(`disaster|${accountId}|${slot}`)
  if (rng() >= DISASTERS.chancePerSlot) return null
  const lo = BUILD_MARGIN
  return {
    id: `disaster-${slot}`,
    slot,
    at: slot * DISASTERS.slotMs + Math.floor(rng() * DISASTERS.slotMs),
    x: randInt(rng, lo, GRID.width - BUILD_MARGIN - 1),
    y: randInt(rng, lo, GRID.height - BUILD_MARGIN - 1),
    radius: randInt(rng, DISASTERS.radiusRange[0], DISASTERS.radiusRange[1]),
  }
}

/**
 * Disasters scheduled in the slots `fromSlot..toSlot` (inclusive), by slot.
 * Returns none when Disasters are disabled in the City settings (Req 28.5).
 */
export function scheduledDisasters(city: Pick<CityState, "id" | "disastersEnabled">, fromSlot: number, toSlot: number): DisasterEvent[] {
  if (!city.disastersEnabled) return []
  const out: DisasterEvent[] = []
  for (let s = fromSlot; s <= toSlot; s++) {
    const e = disasterForSlot(city.id, s)
    if (e) out.push(e)
  }
  return out
}

// ---------------------------------------------------------------------------
// damage (Req 28.6, 28.7, 28.12)

/** Repair cost in Simoleons for a building type, from the Config (integer, at least 1). */
export function repairCostFor(type: string): number {
  const override = DISASTERS.repairCostOverrides[type]
  if (override !== undefined) return Math.max(1, Math.floor(override))
  const coins = BUILDING_BY_ID.get(type)?.cost.coins ?? 0
  return Math.max(1, Math.floor(coins * DISASTERS.repairCostFraction))
}

export function isDamaged(b: Building): boolean {
  return b.damage !== undefined
}

/** True when the building's position lies within the Disaster radius, boundary included. */
export function withinDisaster(b: Pick<Building, "x" | "y">, e: Pick<DisasterEvent, "x" | "y" | "radius">): boolean {
  const dx = b.x - e.x
  const dy = b.y - e.y
  return dx * dx + dy * dy <= e.radius * e.radius
}

/**
 * Puts every undamaged building inside the Disaster radius into the repair
 * state. Roads are never damaged, so the road network stays intact. Returns
 * the same object when no building is hit. Pure.
 */
export function applyDisaster(city: CityState, e: DisasterEvent): CityState {
  let changed = false
  const buildings = city.buildings.map((b) => {
    if (b.damage || defFor(b)?.category === "road" || !withinDisaster(b, e)) return b
    changed = true
    const damage: BuildingDamage = { disasterId: e.id, repairCost: repairCostFor(b.type) }
    return { ...b, damage }
  })
  return changed ? { ...city, buildings } : city
}

/**
 * Applies the Disasters that have occurred up to Server_Time `now` and were not
 * applied before. Called from `settle`. Does nothing while Disasters are disabled.
 */
export function applyScheduledDisasters(city: CityState, now: number): CityState {
  if (!city.disastersEnabled) return city
  const current = disasterSlot(now)
  const last = city.lastDisasterSlot ?? disasterSlot(city.lastSettledAt)
  const from = Math.max(last + 1, current - DISASTERS.maxCatchUpSlots + 1)
  let state = city
  let processed = last
  for (let s = from; s <= current; s++) {
    const e = disasterForSlot(city.id, s)
    if (e && e.at > now) break // not yet occurred; handled by a later settle
    if (e) state = applyDisaster(state, e)
    processed = s
  }
  return processed === city.lastDisasterSlot ? state : { ...state, lastDisasterSlot: processed }
}

// ---------------------------------------------------------------------------
// repair (Req 28.8, 28.9, 28.11)

/** True when an operational fire or police provider's radius reaches the building. */
export function coveredByServiceNetwork(city: Pick<CityState, "buildings">, b: Building): boolean {
  const def = defFor(b)
  if (!def) return false
  const connected = computeConnected(city.buildings)
  const centerOf = (x: Building, d: NonNullable<ReturnType<typeof defFor>>) => {
    const swap = x.rotation === 1 || x.rotation === 3
    return { x: x.x + ((swap ? d.height : d.width) - 1) / 2, y: x.y + ((swap ? d.width : d.height) - 1) / 2 }
  }
  const target = centerOf(b, def)
  const targetTiles = footprintTiles(def, b.x, b.y, b.rotation)
  return city.buildings.some((p) => {
    const pd = defFor(p)
    const kind = pd?.service?.kind
    if (!pd || !kind || !(DISASTERS.discountNetworks as readonly string[]).includes(kind)) return false
    if (p.id === b.id || p.damage || p.suspended || p.status !== "active" || !connected.has(p.id)) return false
    const c = centerOf(p, pd)
    const svc = pd.service!
    if ((svc.coverageWidth ?? 0) > 0 || (svc.coverageHeight ?? 0) > 0) {
      // Area-service coverage rectangle centred on the provider footprint.
      const x0 = c.x - (svc.coverageWidth ?? 0) / 2, x1 = c.x + (svc.coverageWidth ?? 0) / 2
      const y0 = c.y - (svc.coverageHeight ?? svc.coverageWidth ?? 0) / 2, y1 = c.y + (svc.coverageHeight ?? svc.coverageWidth ?? 0) / 2
      return targetTiles.some((t) => t.x + 1 > x0 && t.x < x1 && t.y + 1 > y0 && t.y < y1)
    }
    return Math.hypot(c.x - target.x, c.y - target.y) <= svc.radius
  })
}

/** Simoleons needed to repair `b` now: stored cost minus the service-network discount, rounded down. */
export function repairCostNow(city: Pick<CityState, "buildings">, b: Building): number {
  if (!b.damage) return 0
  const base = b.damage.repairCost
  if (!coveredByServiceNetwork(city, b)) return base
  const fraction = Math.min(1, Math.max(0, DISASTERS.serviceRepairDiscount))
  return base - Math.floor(base * fraction)
}

function fail(code: PlacementError["code"], message: string): ActionResult {
  return { ok: false, error: { code, message } }
}

/** Removes the repair state from a building, leaving every other field untouched. */
function undamaged(b: Building): Building {
  const { damage: _damage, ...rest } = b
  return rest
}

/** Pays the repair cost of one damaged building and restores it (Req 28.8, 28.9). */
export function repairBuilding(city: CityState, buildingId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const target = city.buildings.find((b) => b.id === buildingId)
  if (!target) return fail("not_found", "Building not found.")
  if (!target.damage) return fail("invalid_state", "That building is not damaged.")
  const cost = repairCostNow(city, target)
  if (city.simoleons < cost) return fail("insufficient_funds", "Not enough Simoleons to repair this building.")
  const paid = spendCurrency(city, "simoleons", cost, "adjustment", `Repair ${target.type}`, now, idempotencyKey)
  if (!paid.ok) return fail("insufficient_funds", "Not enough Simoleons to repair this building.")
  const state: CityState = { ...paid.state, buildings: paid.state.buildings.map((b) => (b.id === buildingId ? undamaged(b) : b)) }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

/**
 * Repairs every damaged building in ascending id order, stopping at the first
 * one the balance cannot cover. Convenience for tests and clients.
 */
export function repairAll(city: CityState, now = Date.now()): ActionResult {
  let state = city
  for (const b of [...city.buildings].filter(isDamaged).sort((a, c) => (a.id < c.id ? -1 : a.id > c.id ? 1 : 0))) {
    const r = repairBuilding(state, b.id, now)
    if (!r.ok) return r
    state = r.state
  }
  return { ok: true, state }
}

// ---------------------------------------------------------------------------
// settings

/** Turns Disasters on or off. Enabling starts the schedule at the current slot. */
export function setDisastersEnabled(city: CityState, enabled: boolean, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  if (!!city.disastersEnabled === enabled) return { ok: true, state: withIdempotencyKey(city, idempotencyKey) }
  const state: CityState = enabled
    ? { ...city, disastersEnabled: true, lastDisasterSlot: disasterSlot(now) }
    : { ...city, disastersEnabled: false }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}
