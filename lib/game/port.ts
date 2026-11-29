// Port, Cargo_Ship and Crate rules (buildit-parity-completion Req 13).
// Pure functions only: a Port hosts at most one active Cargo_Ship, each arrival
// carries 3 shipment slots, and loading a Crate is an all-or-nothing inventory
// transition that happens at most once per Crate.

import { ADDED_ITEMS, ITEM_IDS, SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES } from "./config"
import type { StorableId } from "./types"

export type Inventory = Partial<Record<StorableId, number>>

export { PORT } from "./tuning"
import { PORT } from "./tuning"

export interface Crate {
  id: string
  itemId: StorableId
  quantity: number
  rewardSimoleons: number
  loaded: boolean
  loadedAt?: number
}

export interface CargoShipState {
  id: string
  status: "loading" | "departed"
  arrivedAt: number
  departsAt: number
  bonusSimoleons: number
  bonusGoldenKeys: number
  crates: Crate[]
}

export type PortError =
  | { code: "not_found"; message: string }
  | { code: "already_loaded"; message: string }
  | { code: "not_active"; message: string }
  | { code: "insufficient_input"; message: string; missing: Record<string, number> }

// ---------------------------------------------------------------------------
// deterministic randomness

function hashString(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

function rngFor(seed: string): () => number {
  let a = hashString(seed)
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function randInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1))
}

/**
 * Items a Cargo_Ship may request: crafted commercial goods only. Raw factory
 * materials (MATERIAL_IDS) are inputs to production, not shipment cargo.
 */
function itemPool(level: number): StorableId[] {
  const locked = new Set(ADDED_ITEMS.filter((i) => i.unlockLevel > level).map((i) => i.id as string))
  return ITEM_IDS.filter((id) => !locked.has(id)) as StorableId[]
}

function unitPrice(itemId: StorableId): number {
  return SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES[itemId as keyof typeof SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES] ?? 1
}

// ---------------------------------------------------------------------------
// generation (Req 13.2)

/** Builds a newly arrived Cargo_Ship. Pure in (accountId, level, arrivalIndex, arrivedAt). */
export function generateCargoShip(accountId: string, level: number, arrivalIndex: number, arrivedAt: number): CargoShipState {
  const rng = rngFor(`port|${accountId}|${level}|${arrivalIndex}|${arrivedAt}`)
  const pool = itemPool(Math.max(1, Math.floor(level)))
  const count = randInt(rng, PORT.minCrates, PORT.maxCrates)
  const maxQty = Math.min(PORT.maxQtyCap, PORT.baseMaxQty + Math.floor(Math.max(0, level) / PORT.levelsPerQty))
  const crates: Crate[] = []
  for (let i = 0; i < count; i++) {
    const itemId = pool[Math.floor(rng() * pool.length)]
    const quantity = randInt(rng, 1, maxQty)
    const rewardSimoleons = Math.max(0, Math.floor(unitPrice(itemId) * quantity * PORT.rewardMultiplier))
    crates.push({ id: `crate-${arrivalIndex}-${i}`, itemId, quantity, rewardSimoleons, loaded: false })
  }
  const total = crates.reduce((sum, c) => sum + c.rewardSimoleons, 0)
  return {
    id: `ship-${arrivalIndex}-${arrivedAt}`,
    status: "loading",
    arrivedAt,
    departsAt: arrivedAt + PORT.shipDurationMs,
    bonusSimoleons: Math.floor(total * PORT.bonusFraction),
    bonusGoldenKeys: PORT.goldenKeyBonus,
    crates,
  }
}

// ---------------------------------------------------------------------------
// one active ship per Port (Req 13.1)

export function isActive(ship: CargoShipState | null | undefined): ship is CargoShipState {
  return !!ship && ship.status !== "departed"
}

/**
 * A new ship arrives only when no active ship is present; otherwise the
 * current ship is returned unchanged.
 */
export function arriveShip(current: CargoShipState | null | undefined, next: CargoShipState): CargoShipState {
  return isActive(current) ? current : next
}

// ---------------------------------------------------------------------------
// rewards (Req 13.6, 13.7)

export function loadedReward(ship: CargoShipState): number {
  return ship.crates.reduce((sum, c) => sum + (c.loaded ? c.rewardSimoleons : 0), 0)
}

export function isFullyLoaded(ship: CargoShipState): boolean {
  return ship.crates.length > 0 && ship.crates.every((c) => c.loaded)
}

/** Reward owed on departure: full load adds the ship bonus, otherwise loaded Crates only. */
export function departureReward(ship: CargoShipState): number {
  return isFullyLoaded(ship) ? loadedReward(ship) + ship.bonusSimoleons : loadedReward(ship)
}

/** Golden Keys owed on departure: only a fully loaded ship pays the bonus. */
export function departureGoldenKeys(ship: CargoShipState): number {
  return isFullyLoaded(ship) ? ship.bonusGoldenKeys : 0
}

// ---------------------------------------------------------------------------
// loading (Req 13.4, 13.5, 13.9)

export function missingFor(inventory: Inventory, crate: Crate): Record<string, number> {
  const held = inventory[crate.itemId] ?? 0
  return held < crate.quantity ? { [crate.itemId]: crate.quantity - held } : {}
}

export type LoadCrateResult =
  | { ok: true; ship: CargoShipState; inventory: Inventory; reward: number; departed: boolean }
  | { ok: false; error: PortError }

/**
 * Loads one Crate. Succeeds only when the ship is active, the Crate is not yet
 * loaded and the inventory covers it; otherwise nothing changes. When the last
 * Crate loads, the ship departs and `reward` carries the full-load payout.
 */
export function loadCrate(ship: CargoShipState | null | undefined, inventory: Inventory, crateId: string, now: number): LoadCrateResult {
  if (!isActive(ship)) return { ok: false, error: { code: "not_active", message: "No Cargo_Ship is waiting at the Port." } }
  const crate = ship.crates.find((c) => c.id === crateId)
  if (!crate) return { ok: false, error: { code: "not_found", message: "Crate not found." } }
  if (crate.loaded) return { ok: false, error: { code: "already_loaded", message: "That Crate is already loaded." } }
  const missing = missingFor(inventory, crate)
  if (Object.keys(missing).length > 0) {
    return { ok: false, error: { code: "insufficient_input", message: "Not enough items for this Crate.", missing } }
  }
  const nextInventory: Inventory = { ...inventory, [crate.itemId]: (inventory[crate.itemId] ?? 0) - crate.quantity }
  let nextShip: CargoShipState = {
    ...ship,
    crates: ship.crates.map((c) => (c.id === crateId ? { ...c, loaded: true, loadedAt: now } : c)),
  }
  const departed = isFullyLoaded(nextShip)
  const reward = departed ? departureReward(nextShip) : 0
  if (departed) nextShip = { ...nextShip, status: "departed" }
  return { ok: true, ship: nextShip, inventory: nextInventory, reward, departed }
}

// ---------------------------------------------------------------------------
// requesting a replacement ship
// ---------------------------------------------------------------------------

/**
 * A replacement may be requested only while a ship is at the Port and the player
 * has not started loading: once any Crate is loaded the shipment is committed.
 */
export function canRequestNewShip(ship: CargoShipState | null | undefined): ship is CargoShipState {
  return isActive(ship) && ship.crates.every((c) => !c.loaded)
}

// ---------------------------------------------------------------------------
// timeout (Req 13.7)

export function isExpired(ship: CargoShipState, now: number): boolean {
  return isActive(ship) && ship.departsAt <= now
}

/** Departs an expired ship, paying only the loaded Crates. Unchanged ships pay 0. */
export function settleTimeout(ship: CargoShipState, now: number): { ship: CargoShipState; reward: number; departed: boolean } {
  if (!isExpired(ship, now)) return { ship, reward: 0, departed: false }
  return { ship: { ...ship, status: "departed" }, reward: departureReward(ship), departed: true }
}

// ---------------------------------------------------------------------------
// skip (Req 13.8)

/** City_Cash cost to skip the remaining wait for the next ship. Always a positive integer. */
export function skipCost(remainingMs: number): number {
  const hours = Math.ceil(Math.max(0, remainingMs) / (60 * 60 * 1000))
  return PORT.skipBaseCost + hours * PORT.skipCostPerHour
}
