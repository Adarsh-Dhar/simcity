// Architect's Shop: a rotating set of offers (buildit-mechanics-parity-rebuild Req 16.7 to 16.10).
// Pure and deterministic: offers depend only on the rotation index. Values live in architect.catalogue.ts.
import { duplicateAction, spendCurrency, withIdempotencyKey } from "./engine"
import { rngFor } from "./rng"
import type { ActionResult, CityState } from "./types"
import { ARCHITECT_POOL, ARCHITECT_ROTATION_MS, ARCHITECT_SLOT_COUNT, type ArchitectCurrency } from "./architect.catalogue"
export { ARCHITECT_POOL, ARCHITECT_ROTATION_MS, ARCHITECT_SLOT_COUNT }
export interface ArchitectOffer {
  /** Id of the offered item. */
  itemId: string
  name: string
  /** Units granted by one purchase. */
  quantity: number
  currency: ArchitectCurrency
  price: number
  /** Store section the offer belongs to. */
  section: "architect"
}
/** Index of the rotation containing `now`. */
export function architectWindow(now: number): number {
  return Math.floor(now / ARCHITECT_ROTATION_MS)
}

/** Exactly ARCHITECT_SLOT_COUNT distinct offers for rotation index `window`; the same index always gives the same offers, for every player. */
export function architectOffers(window: number): ArchitectOffer[] {
  const rng = rngFor(`architect|${window}`)
  const pool = [...ARCHITECT_POOL]
  // Partial Fisher-Yates shuffle.
  const count = Math.min(ARCHITECT_SLOT_COUNT, pool.length)
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(rng() * (pool.length - i))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, count).map((p) => ({ ...p, section: "architect" as const }))
}

/** Offer ids the player already bought in rotation `window`. */
export function architectPurchased(city: CityState, window: number): readonly string[] {
  return city.architectPurchases?.rotation === window ? city.architectPurchases.itemIds : []
}
/**
 * Buys an Architect offer of the current rotation with City_Cash (SimCash, Simulated; Req 16.9, 16.10).
 * Rejections leave the city unchanged and name the cause: `invalid_state` (bad time), `not_found` (offer not in
 * the current rotation), `already_claimed` (already bought this rotation), `unaffordable` (balance below price).
 * On success the price is debited, `quantity` is granted in `architectItems` and the offer is marked purchased
 * for this player until the rotation index changes. A repeated `key` returns the city unchanged.
 */
export function buyArchitectOffer(city: CityState, itemId: string, now: number, idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  if (!Number.isFinite(now)) return { ok: false, error: { code: "invalid_state", message: "Invalid time." } }
  const window = architectWindow(now)
  const offer = architectOffers(window).find((o) => o.itemId === itemId)
  if (!offer) return { ok: false, error: { code: "not_found", message: "That item is not in the Architect's Shop this rotation." } }
  const bought = architectPurchased(city, window)
  if (bought.includes(offer.itemId)) {
    return { ok: false, error: { code: "already_claimed", message: `${offer.name} is already purchased until the next rotation.` } }
  }
  const spent = spendCurrency(city, offer.currency, offer.price, "store_purchase", `Bought ${offer.name} (Simulated)`, now, idempotencyKey)
  if (!spent.ok) return spent
  const owned = spent.state.architectItems ?? {}
  const state: CityState = {
    ...spent.state,
    architectItems: { ...owned, [offer.itemId]: (owned[offer.itemId] ?? 0) + offer.quantity },
    architectPurchases: { rotation: window, itemIds: [...bought, offer.itemId] },
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}
