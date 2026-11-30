// Trade_Depot and Global_Trade_HQ (Req 13). Buyers and sellers are simulated.
// Item quantity is conserved across listings, the return queue, the Inventory
// and units sold; every Simoleon change is recorded as a `market_trade` entry.

import {
  HOUR_MS,
  ITEM_IDS,
  MARKET,
  MATERIAL_IDS,
  SPECIAL_ITEMS,
  SPECIAL_ITEM_IDS,
  TRADE,
  SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES,
  type SpecialItemId,
} from "./config"
import { bumpAchievement } from "./achievements"
import { tradeDepotMaxPrice } from "./supply.catalogue"
import { bumpEventTask } from "./events"
import { addCurrency, addSpecialItem, bumpObjective, duplicateAction, spendCurrency, tryAddToInventory, withIdempotencyKey } from "./engine"
import type { ActionResult, CityState, PlacementError, StorableId, TradeListing, TradeOffer } from "./types"

export const TRADE_DEPOT_ID = "trade_depot"
export const GLOBAL_TRADE_HQ_ID = "global_trade_hq"

const MINUTE_MS = 60_000

// ---------------------------------------------------------------------------
// Marketplace switch (Req 15.1)

let marketplaceEnabled = false

/**
 * While the online Marketplace is enabled (the Game_Server turns it on), no
 * simulated purchase touches a Listing, Global_Trade_HQ offers are not
 * generated, and new simulated Trade_Listings cannot be created. The offline
 * engine keeps the simulated behaviour.
 */
export function setMarketplaceEnabled(enabled: boolean): void {
  marketplaceEnabled = enabled
}
export function isMarketplaceEnabled(): boolean {
  return marketplaceEnabled
}

function fail(code: PlacementError["code"], message: string): ActionResult {
  return { ok: false, error: { code, message } }
}

let listingCounter = 0
function listingId(now: number): string {
  listingCounter = (listingCounter + 1) % 0xffff
  return `lst-${now.toString(36)}-${listingCounter.toString(36)}${Math.floor(Math.random() * 0xffff).toString(36)}`
}

// ---------------------------------------------------------------------------
// pricing

export function isStorableId(id: string): id is StorableId {
  return (MATERIAL_IDS as readonly string[]).includes(id) || (ITEM_IDS as readonly string[]).includes(id)
}

/** Reference (price band centre) per unit. */
export function referencePrice(itemId: StorableId): number {
  return SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES[itemId]
}

/** Inclusive per-unit price band for a listing of `itemId`. */
export function priceBand(itemId: StorableId): { min: number; max: number } {
  const ref = referencePrice(itemId)
  return { min: ref * (1 - MARKET.priceBandFraction), max: ref * (1 + MARKET.priceBandFraction) }
}

export function isPriceInBand(itemId: StorableId, price: number): boolean {
  if (!Number.isInteger(price) || price < 1) return false
  const { min, max } = priceBand(itemId)
  return price >= min && price <= max
}

/**
 * Simulated buyer demand multiplier (1 at or below the reference price, falling
 * to 0.1 at the top of the band, 0 above the band). Non-increasing in price.
 */
export function saleRateMultiplier(price: number, reference: number): number {
  if (reference <= 0 || price > reference * (1 + MARKET.priceBandFraction)) return 0
  const ratio = price / reference
  if (ratio <= 1) return 1
  return Math.max(0.1, 1 - (0.9 * (ratio - 1)) / MARKET.priceBandFraction)
}

/** Simoleons kept from a sale of `sale` after the market fee, rounded down. */
export function netOfFee(sale: number): number {
  return Math.floor(sale * (1 - MARKET.sellFeeFraction))
}

/**
 * Listing slots one Trade Depot offers: the base count plus any SimCash
 * expansions purchased for that depot, capped at TRADE.maxDepotSlots.
 */
export function depotSlotLimit(city: CityState, buildingId: string): number {
  const extra = city.depotSlotPurchases?.[buildingId] ?? 0
  return Math.min(TRADE.maxDepotSlots, TRADE.depotSlots + Math.max(0, extra))
}

/** Total listing slots across all active Trade Depots in the city. */
export function totalDepotSlots(city: CityState): number {
  return city.buildings
    .filter((b) => b.type === TRADE_DEPOT_ID && b.status === "active")
    .reduce((n, b) => n + depotSlotLimit(city, b.id), 0)
}

/**
 * Buys one additional listing slot for a Trade Depot (10 SimCash each,
 * community reference; unverified pending in-game captures).
 */
export function purchaseDepotSlot(city: CityState, buildingId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const depot = city.buildings.find((b) => b.id === buildingId)
  if (!depot) return fail("not_found", "Trade Depot not found.")
  if (depot.type !== TRADE_DEPOT_ID) return fail("invalid_state", "Slots can only be expanded on a Trade Depot.")
  if (depot.status !== "active") return fail("under_construction", "The Trade Depot is still under construction.")
  if (depotSlotLimit(city, buildingId) >= TRADE.maxDepotSlots) {
    return fail("limit_reached", `A Trade Depot holds at most ${TRADE.maxDepotSlots} listings.`)
  }
  const spent = spendCurrency(city, "cityCash", TRADE.additionalSlotSimCash, "market_trade", `Expanded ${depot.type} listing slots`, now, idempotencyKey)
  if (!spent.ok) return { ok: false, error: spent.error }
  const extra = (spent.state.depotSlotPurchases?.[buildingId] ?? 0) + 1
  const state: CityState = {
    ...spent.state,
    depotSlotPurchases: { ...(spent.state.depotSlotPurchases ?? {}), [buildingId]: extra },
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

function isActive(l: TradeListing): boolean {
  return l.qty > 0
}

// ---------------------------------------------------------------------------
// Trade_Depot actions

export function createListing(
  city: CityState,
  buildingId: string,
  itemId: StorableId,
  qty: number,
  price: number,
  now = Date.now(),
  idempotencyKey?: string,
): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const depot = city.buildings.find((b) => b.id === buildingId)
  if (!depot) return fail("not_found", "Trade Depot not found.")
  if (depot.type !== TRADE_DEPOT_ID) return fail("invalid_state", "Listings can only be created in a Trade Depot.")
  if (depot.status !== "active") return fail("under_construction", "The Trade Depot is still under construction.")
  if (!isStorableId(itemId)) return fail("not_found", "Unknown item.")
  // The seller chooses any positive whole price; the only authoritative cap
  // is the sourced Trade Depot maximum per unit (null blocks the listing).
  if (!Number.isInteger(price) || price < 1) return fail("invalid_state", "Choose a whole price of at least 1 Simoleon per unit.")
  const depotMax = tradeDepotMaxPrice(itemId)
  if (depotMax === null) {
    return fail("invalid_state", "No verified maximum price exists for this item, so it cannot be listed.")
  }
  if (price > depotMax) {
    return fail("invalid_state", `The maximum listing price for this item is ${depotMax} Simoleons per unit.`)
  }
  const held = city.inventory[itemId] ?? 0
  if (!Number.isInteger(qty) || qty < 1 || qty > held) {
    return fail("insufficient_input", "Choose a whole quantity between 1 and the amount you hold.")
  }
  const used = city.tradeListings.filter((l) => l.buildingId === buildingId && isActive(l)).length
  if (used >= depotSlotLimit(city, buildingId)) return fail("slots_full", "Every listing slot is in use.")
  if (marketplaceEnabled) return fail("invalid_state", "Listings are created on the Marketplace.")

  const advertisedUntil = now + TRADE.advertisementHours * HOUR_MS
  const listing: TradeListing = {
    id: listingId(now),
    buildingId,
    itemId,
    qty,
    price,
    expiresAt: advertisedUntil,
    advertisedUntil,
    proceeds: 0,
  }
  const state: CityState = {
    ...city,
    inventory: { ...city.inventory, [itemId]: held - qty },
    tradeListings: [...city.tradeListings, listing],
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

export function collectListingProceeds(city: CityState, id: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const listing = city.tradeListings.find((l) => l.id === id)
  if (!listing) return fail("not_found", "Listing not found.")
  if (listing.proceeds <= 0) return fail("invalid_state", "There are no proceeds to collect.")
  const credit = addCurrency(city, "simoleons", listing.proceeds, `Collected ${listing.itemId} sales`, now, idempotencyKey, "market_trade")
  const left = listing.proceeds - credit.entry.delta
  const tradeListings = city.tradeListings.flatMap((l) => {
    if (l.id !== id) return [l]
    // A sold-out or cancelled listing disappears once fully paid out.
    return !isActive(l) && left <= 0 ? [] : [{ ...l, proceeds: left }]
  })
  // Collecting sale proceeds counts as completing a trade.
  const state = bumpEventTask(bumpAchievement(bumpObjective({ ...credit.state, tradeListings }, "complete_trade", 1), "trades_completed", 1), "complete_trade", now)
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

export function cancelListing(city: CityState, id: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const listing = city.tradeListings.find((l) => l.id === id)
  if (!listing) return fail("not_found", "Listing not found.")
  if (!isActive(listing)) return fail("invalid_state", "That listing is no longer active.")
  const added = tryAddToInventory(city, listing.itemId, listing.qty)
  if (!added.ok) return { ok: false, error: added.error }
  // The slot is freed (qty 0); any held proceeds stay collectible.
  const tradeListings = added.state.tradeListings.flatMap((l) => {
    if (l.id !== id) return [l]
    return l.proceeds > 0 ? [{ ...l, qty: 0, saleCarry: 0 }] : []
  })
  return { ok: true, state: withIdempotencyKey({ ...added.state, tradeListings }, idempotencyKey) }
}

/** Moves a queued (expired, unsold) quantity into the Inventory once it fits. */
export function collectReturnQueue(city: CityState, itemId: StorableId, now = Date.now(), idempotencyKey?: string): ActionResult {
  void now
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const queued = city.tradeReturnQueue[itemId] ?? 0
  if (queued <= 0) return fail("invalid_state", "Nothing is waiting in the return queue.")
  const added = tryAddToInventory(city, itemId, queued)
  if (!added.ok) return { ok: false, error: added.error }
  const { [itemId]: _gone, ...rest } = added.state.tradeReturnQueue
  return { ok: true, state: withIdempotencyKey({ ...added.state, tradeReturnQueue: rest }, idempotencyKey) }
}

// ---------------------------------------------------------------------------
// Global_Trade_HQ

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Deterministic offer list for the refresh that happened at `at`. */
export function generateOffers(at: number): TradeOffer[] {
  const rand = mulberry32(Math.floor(at / 1000))
  const specials = SPECIAL_ITEM_IDS.filter((id) => SPECIAL_ITEMS[id].tradePrice !== undefined)
  const pool: (StorableId | SpecialItemId)[] = [...specials, ...MATERIAL_IDS, ...ITEM_IDS]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, TRADE.hq.offerCount).map((itemId, i) => {
    const special = (SPECIAL_ITEM_IDS as readonly string[]).includes(itemId)
    const qty = special ? 1 : 1 + Math.floor(rand() * 5)
    const unit = special
      ? SPECIAL_ITEMS[itemId as SpecialItemId].tradePrice!
      : Math.max(1, Math.round(referencePrice(itemId as StorableId) * (1 + MARKET.municipalExchangeSpread)))
    return { id: `offer-${at}-${i}`, itemId, qty, price: unit * qty, sold: false }
  })
}

export function hasGlobalTradeHQ(city: Pick<CityState, "buildings">): boolean {
  return city.buildings.some((b) => b.type === GLOBAL_TRADE_HQ_ID)
}

/**
 * Generates offers when none were ever generated, and replaces them once per
 * elapsed refresh interval. A gap spanning several intervals yields the list of
 * the latest elapsed boundary, so repeated calls are idempotent.
 */
export function refreshGlobalOffers(city: CityState, now: number): CityState {
  if (!hasGlobalTradeHQ(city)) return city
  if (marketplaceEnabled) return city
  const interval = TRADE.hq.refreshIntervalMinutes * MINUTE_MS
  const last = city.globalOffersRefreshedAt
  if (last <= 0) {
    return { ...city, globalOffers: generateOffers(now), globalOffersRefreshedAt: now }
  }
  const elapsed = Math.floor((now - last) / interval)
  if (elapsed < 1) return city
  const boundary = last + elapsed * interval
  return { ...city, globalOffers: generateOffers(boundary), globalOffersRefreshedAt: boundary }
}

export function buyGlobalOffer(city: CityState, offerId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  // On the Game_Server the Marketplace is enabled and Global_Trade_HQ shows
  // real Player Sell_Listings (lib/server/market.ts listRegionListings); the
  // simulated offer list is an offline-only fallback and is never sold here.
  if (marketplaceEnabled) return fail("invalid_state", "Global Trade HQ listings are handled by the Marketplace.")
  const offer = city.globalOffers.find((o) => o.id === offerId)
  if (!offer || offer.sold || offer.expired) return fail("already_settled", "That offer is no longer available.")
  if (city.simoleons < offer.price) return fail("unaffordable", "Not enough Simoleons.")

  const isSpecial = (SPECIAL_ITEM_IDS as readonly string[]).includes(offer.itemId)
  let state: CityState = city
  if (isSpecial) {
    const id = offer.itemId as SpecialItemId
    if ((city.specialItems[id] ?? 0) + offer.qty > SPECIAL_ITEMS[id].maxHeld) {
      return fail("limit_reached", `You can hold at most ${SPECIAL_ITEMS[id].maxHeld} ${SPECIAL_ITEMS[id].name}.`)
    }
  } else {
    const added = tryAddToInventory(city, offer.itemId as StorableId, offer.qty)
    if (!added.ok) return { ok: false, error: added.error }
    state = added.state
  }
  const spent = spendCurrency(state, "simoleons", offer.price, "market_trade", `Bought ${offer.qty} ${offer.itemId}`, now, idempotencyKey)
  if (!spent.ok) return { ok: false, error: spent.error }
  state = spent.state
  if (isSpecial) state = addSpecialItem(state, offer.itemId as SpecialItemId, offer.qty, `Bought ${offer.itemId}`, now, idempotencyKey).state
  state = { ...state, globalOffers: state.globalOffers.map((o) => (o.id === offerId ? { ...o, sold: true } : o)) }
  state = bumpObjective(state, "complete_trade", 1)
  state = bumpAchievement(state, "trades_completed", 1)
  state = bumpEventTask(state, "complete_trade", now)
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

// ---------------------------------------------------------------------------
// settle

/**
 * Advances trade over [from, to]: simulated buyers purchase from active
 * listings, expired listings return their unsold units (to the Inventory, or
 * the return queue when storage is full), and Global_Trade_HQ offers refresh.
 */
export function settleTrade(city: CityState, from: number, to: number): CityState {
  // Req 15.1: with the Marketplace enabled, simulated purchases never change a listing.
  if (marketplaceEnabled) return city
  let state = city
  if (state.tradeListings.length > 0) {
    let working = state
    const kept: TradeListing[] = []
    // Oldest expiry first so earlier returns claim storage first.
    const ordered = [...state.tradeListings].sort((a, b) => a.expiresAt - b.expiresAt)
    const replaced = new Map<string, TradeListing | null>()
    for (const l of ordered) {
      if (!isActive(l)) {
        replaced.set(l.id, l)
        continue
      }
      // Listings written before the advertisement model used the legacy
      // listing window; new listings advertise for TRADE.advertisementHours.
      const windowHours = l.advertisedUntil !== undefined ? TRADE.advertisementHours : TRADE.listingDurationHours
      const start = Math.max(from, l.expiresAt - windowHours * HOUR_MS)
      const end = Math.min(to, l.expiresAt)
      let next = l
      if (end > start) {
        const rate = TRADE.baseSalesPerHour * saleRateMultiplier(l.price, referencePrice(l.itemId))
        if (rate > 0) {
          const total = (l.saleCarry ?? 0) + (rate * (end - start)) / HOUR_MS
          const units = Math.min(l.qty, Math.floor(total + 1e-9))
          const left = l.qty - units
          next = {
            ...l,
            qty: left,
            proceeds: l.proceeds + (units > 0 ? netOfFee(units * l.price) : 0),
            saleCarry: left > 0 ? Math.max(0, total - units) : 0,
          }
        }
      }
      if (l.expiresAt <= to && next.qty > 0) {
        const added = tryAddToInventory(working, next.itemId, next.qty)
        if (added.ok) {
          working = added.state
        } else {
          working = { ...working, tradeReturnQueue: { ...working.tradeReturnQueue, [next.itemId]: (working.tradeReturnQueue[next.itemId] ?? 0) + next.qty } }
        }
        next = { ...next, qty: 0, saleCarry: 0 }
      }
      replaced.set(l.id, next)
    }
    for (const l of state.tradeListings) {
      const r = replaced.get(l.id)
      // Drop fully settled listings: nothing left to sell and nothing to collect.
      if (r && (isActive(r) || r.proceeds > 0)) kept.push(r)
    }
    state = { ...working, tradeListings: kept }
  }
  return refreshGlobalOffers(state, to)
}

// ---------------------------------------------------------------------------
// Municipal exchange (Req 15.7)

/** Special_Items the municipal exchange sells (those with a reference trade price). */
export const MUNICIPAL_SPECIAL_IDS: readonly SpecialItemId[] = SPECIAL_ITEM_IDS.filter((id) => SPECIAL_ITEMS[id].tradePrice !== undefined)

/** Price per unit: the reference price adjusted by `MARKET.municipalExchangeSpread`. */
export function municipalSpecialPrice(id: SpecialItemId): number {
  const ref = SPECIAL_ITEMS[id].tradePrice
  if (ref === undefined) throw new Error(`${id} has no reference price`)
  return Math.max(1, Math.round(ref * (1 + MARKET.municipalExchangeSpread)))
}

/** Buys `qty` of a Special_Item from the municipal exchange. */
export function buyMunicipalSpecial(city: CityState, itemId: SpecialItemId, qty: number, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  if (!MUNICIPAL_SPECIAL_IDS.includes(itemId)) return fail("not_found", "The municipal exchange does not sell that item.")
  if (!Number.isInteger(qty) || qty < 1) return fail("insufficient_input", "Choose a whole quantity of at least 1.")
  const def = SPECIAL_ITEMS[itemId]
  if ((city.specialItems[itemId] ?? 0) + qty > def.maxHeld) return fail("limit_reached", `You can hold at most ${def.maxHeld} ${def.name}.`)
  const price = municipalSpecialPrice(itemId) * qty
  if (city.simoleons < price) return fail("unaffordable", "Not enough Simoleons.")
  const spent = spendCurrency(city, "simoleons", price, "market_trade", `Bought ${qty} ${itemId}`, now, idempotencyKey)
  if (!spent.ok) return { ok: false, error: spent.error }
  let state = addSpecialItem(spent.state, itemId, qty, `Bought ${itemId}`, now, idempotencyKey).state
  state = bumpObjective(state, "complete_trade", 1)
  state = bumpAchievement(state, "trades_completed", 1)
  state = bumpEventTask(state, "complete_trade", now)
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

// ---------------------------------------------------------------------------
// Legacy conversion (Req 15.8, 15.9)

export interface LegacySellListing {
  itemId: StorableId
  qty: number
  price: number
  expiresAt: number
}

/**
 * Pure split of a City's simulated trade state. Open Trade_Listings give up
 * their remaining units (returned as `listings` for the caller to place on the
 * Marketplace) and keep their accumulated proceeds collectable. Open
 * `globalOffers` are marked expired with nothing returned.
 */
export function splitLegacyTrade(city: CityState): { city: CityState; listings: LegacySellListing[] } {
  const listings: LegacySellListing[] = []
  const tradeListings = city.tradeListings.flatMap((l) => {
    if (l.qty <= 0) return [l]
    listings.push({ itemId: l.itemId, qty: l.qty, price: l.price, expiresAt: l.expiresAt })
    return l.proceeds > 0 ? [{ ...l, qty: 0, saleCarry: 0 }] : []
  })
  const globalOffers = city.globalOffers.map((o) => (o.sold || o.expired ? o : { ...o, expired: true }))
  const offersChanged = globalOffers.some((o, i) => o !== city.globalOffers[i])
  if (listings.length === 0 && !offersChanged) return { city, listings }
  return { city: { ...city, tradeListings, globalOffers }, listings }
}

/** True when the City still holds simulated listings with units or live offers. */
export function hasLegacyTrade(city: CityState): boolean {
  return city.tradeListings.some((l) => l.qty > 0) || city.globalOffers.some((o) => !o.sold && !o.expired)
}
