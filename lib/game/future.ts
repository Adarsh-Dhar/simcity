// Future District and Neo Credits (buildit-parity-gap-closure M4, Req 8).
// Pure functions only. `neoCredits` changes only through a Future_District delivery
// (`creditFutureDelivery`) or a Neo Exchange transaction (`buyNeoCredits`, `sellNeoCredits`).
// Engine imports are used inside functions only, so the engine -> themes -> future cycle is safe.

import { OMEGA_ITEM_IDS, type ThemedRegionDef } from "./config"
import { addCurrency, duplicateAction, spendCurrency, withIdempotencyKey } from "./engine"
import type { CityState, PlacementError } from "./types"

/** Capital_City level that unlocks founding a Future_District (Req 8.2, 8.3). */
export const FUTURE_DISTRICT_CAPITAL_LEVEL = 30

/** Theme id of the Future_District (`CityState.satelliteTheme`). */
export const FUTURE_DISTRICT_ID = "future"

/** Building id a Neo Exchange transaction requires in the Future_District. */
export const NEO_EXCHANGE_BUILDING_ID = "neo_exchange"

/** Neo Exchange rates. Selling returns less than buying costs, so the loop never creates value. */
export const NEO_EXCHANGE = {
  /** Simoleons charged per 1 Neo Credit bought. */
  simoleonsPerCreditBuy: 100,
  /** Simoleons paid per 1 Neo Credit sold. */
  simoleonsPerCreditSell: 60,
  /** Largest single transaction, in Neo Credits. */
  maxPerTransaction: 1000,
} as const

/** Neo Credits delivered per unit of each Omega item (Req 8.8). */
export const NEO_DELIVERY_RATE: Readonly<Record<string, number>> = { omega_cell: 5, omega_core: 15 }

/**
 * The Future_District as a Themed_Region-shaped entry. It is not part of the
 * `THEMED_REGIONS` ladder; `themedRegionById` consults it separately.
 */
export const FUTURE_DISTRICT_THEME: ThemedRegionDef = {
  id: FUTURE_DISTRICT_ID,
  name: "Future District",
  theme: "Neon towers, automated logistics and Omega industry",
  outputMultipliers: {},
  mapLayout: {
    width: 40,
    height: 40,
    terrain: "highland",
    palette: { ground: "#b8c2d0", accent: "#7a5cff", water: "#4a8fd6" },
    props: ["antenna", "solar_panel", "glass_tower"],
  },
  materials: [
    { id: "omega_alloy", name: "Omega Alloy" },
    { id: "omega_crystal", name: "Omega Crystal" },
  ],
  factories: [
    { id: "omega_alloy_factory", name: "Omega Alloy Factory" },
    { id: "omega_crystal_factory", name: "Omega Crystal Factory" },
  ],
  zones: [],
  craftingShops: [{ id: "omega_workshop", name: "Omega Workshop" }],
  regionalCurrency: { id: "neo_credits", name: "Neo Credits" },
  populationMilestone: 0,
}

export type FutureCreateCheck = { ok: true } | { ok: false; error: "locked" | "limit_reached" }

/**
 * Whether an Account may found its Future_District (Req 8.2 to 8.4): Capital level
 * at least 30 and no existing Future_District. Monotonic in `capitalLevel`.
 */
export function checkFutureDistrictCreation(capitalLevel: number, hasExistingFuture: boolean): FutureCreateCheck {
  if (hasExistingFuture) return { ok: false, error: "limit_reached" }
  if (!(capitalLevel >= FUTURE_DISTRICT_CAPITAL_LEVEL)) return { ok: false, error: "locked" }
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Neo Credits

/** Current balance, never negative (Req 8.7). */
export function neoCreditsBalance(city: Pick<CityState, "neoCredits">): number {
  const n = city.neoCredits
  return typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0
}

export interface NeoLine {
  resource: string
  delta: number
}

export type NeoResult<T = object> = ({ ok: true; state: CityState; lines: NeoLine[] } & T) | { ok: false; error: PlacementError }

function fail(code: PlacementError["code"], message: string): { ok: false; error: PlacementError } {
  return { ok: false, error: { code, message } }
}

function hasActiveNeoExchange(city: CityState): boolean {
  return city.buildings.some((b) => b.type === NEO_EXCHANGE_BUILDING_ID && b.status === "active")
}

function checkExchangeRequest(city: CityState, amount: number): { ok: false; error: PlacementError } | null {
  if (city.satelliteTheme !== FUTURE_DISTRICT_ID) return fail("invalid_state", "Neo Credits are used only in a Future District.")
  if (!Number.isInteger(amount) || amount < 1 || amount > NEO_EXCHANGE.maxPerTransaction) {
    return fail("invalid_state", `Amount must be a whole number from 1 to ${NEO_EXCHANGE.maxPerTransaction}.`)
  }
  if (!hasActiveNeoExchange(city)) return fail("not_found", "Build a Neo Exchange first.")
  return null
}

/** Buy `amount` Neo Credits with Simoleons at the Neo Exchange (Req 8.8). */
export function buyNeoCredits(
  city: CityState,
  amount: number,
  now: number,
  idempotencyKey?: string,
): NeoResult<{ neoCreditsGranted: number }> {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate && duplicate.ok) return { ok: true, state: duplicate.state, lines: [], neoCreditsGranted: 0 }
  const rejected = checkExchangeRequest(city, amount)
  if (rejected) return rejected
  const cost = amount * NEO_EXCHANGE.simoleonsPerCreditBuy
  const spent = spendCurrency(city, "simoleons", cost, "market_trade", `Bought ${amount} Neo Credits`, now, idempotencyKey)
  if (!spent.ok) return spent
  return {
    ok: true,
    state: withIdempotencyKey({ ...spent.state, neoCredits: neoCreditsBalance(city) + amount }, idempotencyKey),
    lines: [
      { resource: "simoleons", delta: -cost },
      { resource: "neoCredits", delta: amount },
    ],
    neoCreditsGranted: amount,
  }
}

/** Sell `amount` Neo Credits for Simoleons at the Neo Exchange (Req 8.8). */
export function sellNeoCredits(
  city: CityState,
  amount: number,
  now: number,
  idempotencyKey?: string,
): NeoResult<{ simoleonsGranted: number }> {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate && duplicate.ok) return { ok: true, state: duplicate.state, lines: [], simoleonsGranted: 0 }
  const rejected = checkExchangeRequest(city, amount)
  if (rejected) return rejected
  const balance = neoCreditsBalance(city)
  if (balance < amount) return fail("unaffordable", "Not enough Neo Credits.")
  const granted = amount * NEO_EXCHANGE.simoleonsPerCreditSell
  const credited = addCurrency({ ...city, neoCredits: balance - amount }, "simoleons", granted, `Sold ${amount} Neo Credits`, now, idempotencyKey, "market_trade")
  // Simoleons are capped; reject instead of destroying value.
  if (credited.entry.delta !== granted) return fail("limit_reached", "That sale would exceed the Simoleon cap.")
  return {
    ok: true,
    state: withIdempotencyKey(credited.state, idempotencyKey),
    lines: [
      { resource: "neoCredits", delta: -amount },
      { resource: "simoleons", delta: granted },
    ],
    simoleonsGranted: granted,
  }
}

/**
 * Neo Credits earned by delivering Omega items from a Future_District (Req 8.8).
 * Any other city, and any non-Omega output, earns nothing, so the balance is
 * unchanged outside a Future_District.
 */
export function neoCreditsForDelivery(outputs: Readonly<Record<string, number>>): number {
  let total = 0
  for (const id of OMEGA_ITEM_IDS) {
    const qty = outputs[id]
    if (typeof qty === "number" && Number.isFinite(qty) && qty > 0) total += Math.floor(qty) * (NEO_DELIVERY_RATE[id] ?? 0)
  }
  return total
}

/** Credit Neo Credits for a delivery of `outputs`. Returns the city unchanged outside a Future_District. */
export function creditFutureDelivery(city: CityState, outputs: Readonly<Record<string, number>>): CityState {
  if (city.satelliteTheme !== FUTURE_DISTRICT_ID) return city
  const earned = neoCreditsForDelivery(outputs)
  if (earned <= 0) return city
  return { ...city, neoCredits: neoCreditsBalance(city) + earned }
}
