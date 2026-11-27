// Architect's Shop: a rotating set of offers (buildit-parity-gap-closure M8, Req 14.1 to 14.4).
// Pure and deterministic: offers depend only on the rotation window.

import { duplicateAction, spendCurrency, withIdempotencyKey } from "./engine"
import { rngFor } from "./rng"
import type { ActionResult, CityState } from "./types"
import { ARCHITECT_SHOP } from "./tuning"

export interface ArchitectOffer {
  /** Id of the offered item. */
  itemId: string
  name: string
  /** Price in City_Cash (Simulated; unsourced placeholder). */
  price: number
  /** Store section the offer belongs to. */
  section: "architect"
}

/** Original item pool; names are invented. Must hold at least ARCHITECT_SHOP.slots entries. */
export const ARCHITECT_POOL: readonly { itemId: string; name: string; price: number }[] = [
  { itemId: "arch_glass_pavilion", name: "Glass Pavilion", price: 18 },
  { itemId: "arch_terrace_garden", name: "Terrace Garden", price: 12 },
  { itemId: "arch_clock_plaza", name: "Clock Plaza", price: 15 },
  { itemId: "arch_brick_lofts", name: "Brick Lofts", price: 20 },
  { itemId: "arch_lantern_walk", name: "Lantern Walk", price: 10 },
  { itemId: "arch_copper_dome", name: "Copper Dome", price: 25 },
  { itemId: "arch_stone_bridge", name: "Stone Footbridge", price: 14 },
  { itemId: "arch_sky_atrium", name: "Sky Atrium", price: 30 },
]

/** Index of the rotation window containing `now`. */
export function architectWindow(now: number): number {
  return Math.floor(now / ARCHITECT_SHOP.rotationMs)
}

/** Exactly ARCHITECT_SHOP.slots distinct offers for `window`; same window gives the same offers. */
export function architectOffers(window: number): ArchitectOffer[] {
  const rng = rngFor(`architect|${window}`)
  const pool = [...ARCHITECT_POOL]
  // Partial Fisher-Yates shuffle.
  const count = Math.min(ARCHITECT_SHOP.slots, pool.length)
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(rng() * (pool.length - i))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, count).map((p) => ({ ...p, section: "architect" as const }))
}

/**
 * Buys an Architect offer of the current rotation window with City_Cash (SimCash, Simulated; Req 14.9).
 * Rejects items outside `architectOffers(architectWindow(now))` with `not_found` and an
 * unaffordable balance with `unaffordable`. Like the premium store, the price is charged and the
 * item granted in one state transition (here: +1 in `architectItems`). A repeated `key` returns
 * the city unchanged (Idempotency_Guard).
 */
export function buyArchitectOffer(city: CityState, itemId: string, now: number, idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  if (!Number.isFinite(now)) return { ok: false, error: { code: "invalid_state", message: "Invalid time." } }
  const offer = architectOffers(architectWindow(now)).find((o) => o.itemId === itemId)
  if (!offer) return { ok: false, error: { code: "not_found", message: "That item is not in the Architect's Shop right now." } }
  const spent = spendCurrency(city, "cityCash", offer.price, "store_purchase", `Bought ${offer.name} (Simulated)`, now, idempotencyKey)
  if (!spent.ok) return spent
  const owned = spent.state.architectItems ?? {}
  const state: CityState = { ...spent.state, architectItems: { ...owned, [offer.itemId]: (owned[offer.itemId] ?? 0) + 1 } }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}
