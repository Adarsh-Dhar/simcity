// Premium store, regional currency, keys and expansion items
// (buildit-parity-completion Req 16 and 17).
// Pure functions only. Every purchase is Simulated: it charges in-game currency
// (City_Cash, Simoleons or one region's Regional_Currency) and never touches a
// payment provider. A purchase deducts the price and grants the item in one
// state transition, or changes nothing.

import {
  KEYED_REWARD_TABLES,
  REGIONAL_EXCHANGE,
  SPECIAL_ITEMS,
  STORAGE_EXPANSION,
  STORE_ITEMS,
  ALL_REGION_DEFS,
  type KeyTierId,
  type KeyedRewardDef,
  type SpecialItemId,
  type StoreItemDef,
} from "./config"
import { addCurrency, addSpecialItem, duplicateAction, spendCurrency, spendSpecialItem, withIdempotencyKey } from "./engine"
import { OFFICIAL_REGIONS } from "./regions.catalogue"
import { adjacentUnlockedPlot, isPlotUnlocked, plotById } from "./plots"
import type { CityState, PlacementError } from "./types"

/** One signed balance change produced by an operation; the lines of an operation sum to its balance delta (Req 17.9). */
export interface StoreLedgerLine {
  resource: string
  delta: number
}

export type StoreResult<T = object> = ({ ok: true; state: CityState; lines: StoreLedgerLine[] } & T) | { ok: false; error: PlacementError }

function fail(code: PlacementError["code"], message: string): { ok: false; error: PlacementError } {
  return { ok: false, error: { code, message } }
}

// ---------------------------------------------------------------------------
// catalogue

export function storeItemById(id: string): StoreItemDef | undefined {
  return STORE_ITEMS.find((i) => i.id === id)
}

/** Goods priced in the Regional_Currency of `regionId` only (Req 17.7). */
export function regionalGoods(regionId: string): StoreItemDef[] {
  return STORE_ITEMS.filter((i) => i.section === "regional" && i.regionId === regionId)
}

export function regionalCurrencyBalance(city: Pick<CityState, "regionalCurrency">, regionId: string): number {
  return Math.max(0, Math.floor(city.regionalCurrency?.[regionId] ?? 0))
}

// ---------------------------------------------------------------------------
// regional currency (Req 17.6)

/** A region id of the founding ladder, a retired region or an Official_Region. */
function isKnownRegionId(regionId: string): boolean {
  return ALL_REGION_DEFS.some((r) => r.id === regionId) || OFFICIAL_REGIONS.some((r) => r.id === regionId)
}

/** Credit Regional_Currency to the earning region only; other regions are untouched. */
export function creditRegionalCurrency(city: CityState, regionId: string, amount: number): StoreResult {
  if (!isKnownRegionId(regionId)) return fail("not_found", "Unknown region.")
  if (!Number.isInteger(amount) || amount < 1) return fail("invalid_state", "Amount must be a whole number of at least 1.")
  const next = { ...(city.regionalCurrency ?? {}), [regionId]: regionalCurrencyBalance(city, regionId) + amount }
  return { ok: true, state: { ...city, regionalCurrency: next }, lines: [{ resource: `regional:${regionId}`, delta: amount }] }
}

/** Debit Regional_Currency from one region only; rejects (unchanged) when the balance is below `amount`. A balance equal to `amount` leaves 0. */
export function debitRegionalCurrency(city: CityState, regionId: string, amount: number): StoreResult {
  if (!isKnownRegionId(regionId)) return fail("not_found", "Unknown region.")
  if (!Number.isInteger(amount) || amount < 1) return fail("invalid_state", "Amount must be a whole number of at least 1.")
  const balance = regionalCurrencyBalance(city, regionId)
  if (balance < amount) return fail("unaffordable", "Not enough Regional Currency.")
  const next = { ...(city.regionalCurrency ?? {}), [regionId]: balance - amount }
  return { ok: true, state: { ...city, regionalCurrency: next }, lines: [{ resource: `regional:${regionId}`, delta: -amount }] }
}

/** Units of `regionId` currency that can still be exchanged today, given units already exchanged today. */
export function exchangeRemainingToday(exchangedToday: number): number {
  return Math.max(0, REGIONAL_EXCHANGE.dailyLimit - Math.max(0, Math.floor(exchangedToday)))
}

/**
 * Exchange Regional_Currency for Simoleons at REGIONAL_EXCHANGE.simoleonsPerUnit (Req 17.8).
 * `exchangedToday` is the account's units already exchanged for this region on the current UTC day.
 */
export function exchangeRegionalCurrency(
  city: CityState,
  regionId: string,
  amount: number,
  exchangedToday: number,
  now: number,
  idempotencyKey?: string,
): StoreResult<{ simoleonsGranted: number }> {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate && duplicate.ok) return { ok: true, state: duplicate.state, lines: [], simoleonsGranted: 0 }
  if (!isKnownRegionId(regionId)) return fail("not_found", "Unknown region.")
  if (!Number.isInteger(amount) || amount < 1) return fail("invalid_state", "Amount must be a whole number of at least 1.")
  if (amount > exchangeRemainingToday(exchangedToday)) return fail("limit_reached", "That is more than today's exchange limit allows.")
  const balance = regionalCurrencyBalance(city, regionId)
  if (balance < amount) return fail("insufficient_funds", "Not enough Regional Currency.")

  const granted = amount * REGIONAL_EXCHANGE.simoleonsPerUnit
  const credited = addCurrency(
    { ...city, regionalCurrency: { ...(city.regionalCurrency ?? {}), [regionId]: balance - amount } },
    "simoleons",
    granted,
    `Exchanged ${amount} ${regionId} currency`,
    now,
    idempotencyKey,
    "regional_exchange",
  )
  // Simoleons are capped; reject instead of silently destroying value (conservation).
  if (credited.entry.delta !== granted) return fail("limit_reached", "That exchange would exceed the Simoleon cap.")
  return {
    ok: true,
    state: withIdempotencyKey(credited.state, idempotencyKey),
    lines: [
      { resource: `regional:${regionId}`, delta: -amount },
      { resource: "simoleons", delta: granted },
    ],
    simoleonsGranted: granted,
  }
}

// ---------------------------------------------------------------------------
// store purchase (Req 17.3, 17.4)

export function storePrice(item: StoreItemDef): { resource: string; amount: number } {
  return { resource: item.currency === "regional" ? `regional:${item.regionId}` : item.currency, amount: item.price }
}

/**
 * Buy a store item with in-game currency only. Rejects (state unchanged) when the
 * balance is below the price or a granted Special_Item would exceed its holding cap.
 * Pass-track items return `passTrack` for the caller to unlock; the price is still charged here.
 */
export function purchaseStoreItem(
  city: CityState,
  itemId: string,
  now: number,
  idempotencyKey?: string,
): StoreResult<{ item: StoreItemDef; passTrack?: "premium" | "premium_plus" }> {
  const item = storeItemById(itemId)
  if (!item) return fail("not_found", "Unknown store item.")
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate && duplicate.ok) return { ok: true, state: duplicate.state, lines: [], item }

  for (const [id, qty] of Object.entries(item.specialItems ?? {}) as [SpecialItemId, number][]) {
    if ((city.specialItems[id] ?? 0) + qty > SPECIAL_ITEMS[id].maxHeld) {
      return fail("limit_reached", `You can hold at most ${SPECIAL_ITEMS[id].maxHeld} ${SPECIAL_ITEMS[id].name}.`)
    }
  }

  let state = city
  const lines: StoreLedgerLine[] = []
  if (item.currency === "regional") {
    const region = item.regionId ?? ""
    const balance = regionalCurrencyBalance(city, region)
    if (balance < item.price) return fail("insufficient_funds", "Not enough Regional Currency.")
    state = { ...state, regionalCurrency: { ...(state.regionalCurrency ?? {}), [region]: balance - item.price } }
    lines.push({ resource: `regional:${region}`, delta: -item.price })
  } else {
    const spent = spendCurrency(state, item.currency, item.price, "store_purchase", `Bought ${item.name} (Simulated)`, now, idempotencyKey)
    if (!spent.ok) return spent
    state = spent.state
    lines.push({ resource: item.currency, delta: -item.price })
  }
  for (const [id, qty] of Object.entries(item.specialItems ?? {}) as [SpecialItemId, number][]) {
    state = addSpecialItem(state, id, qty, `Bought ${item.name} (Simulated)`, now, idempotencyKey).state
    lines.push({ resource: id, delta: qty })
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey), lines, item, passTrack: item.passTrack }
}

// ---------------------------------------------------------------------------
// keyed rewards (Req 16.2, 16.3)

function hashString(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** Deterministic weighted draw from a tier's reward table. */
export function drawKeyedReward(tier: KeyTierId, seed: string): KeyedRewardDef {
  const table = KEYED_REWARD_TABLES[tier]
  const total = table.reduce((sum, r) => sum + r.weight, 0)
  let roll = hashString(`${tier}:${seed}`) % total
  for (const reward of table) {
    if (roll < reward.weight) return reward
    roll -= reward.weight
  }
  return table[table.length - 1]
}

/**
 * Spend one key of `tier` and grant a reward from that tier's table. Without a key the
 * request is rejected and nothing changes (all-or-nothing).
 */
export function spendKey(
  city: CityState,
  tier: KeyTierId,
  seed: string,
  now: number,
  idempotencyKey?: string,
): StoreResult<{ reward: KeyedRewardDef }> {
  if (!(tier in KEYED_REWARD_TABLES)) return fail("not_found", "Unknown key.")
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate && duplicate.ok) return { ok: true, state: duplicate.state, lines: [], reward: KEYED_REWARD_TABLES[tier][0] }
  const reward = drawKeyedReward(tier, seed)
  for (const [id, qty] of Object.entries(reward.specialItems ?? {}) as [SpecialItemId, number][]) {
    // The key being spent frees one slot only if the reward is the same key.
    const freed = id === tier ? 1 : 0
    if ((city.specialItems[id] ?? 0) - freed + qty > SPECIAL_ITEMS[id].maxHeld) {
      return fail("limit_reached", `You can hold at most ${SPECIAL_ITEMS[id].maxHeld} ${SPECIAL_ITEMS[id].name}.`)
    }
  }
  const spent = spendSpecialItem(city, tier, 1, `Opened ${SPECIAL_ITEMS[tier].name}`, now, idempotencyKey, "keyed_reward")
  if (!spent.ok) return spent
  let state = spent.state
  const lines: StoreLedgerLine[] = [{ resource: tier, delta: -1 }]
  if (reward.simoleons) {
    state = addCurrency(state, "simoleons", reward.simoleons, `Keyed reward ${reward.id}`, now, idempotencyKey, "keyed_reward").state
    lines.push({ resource: "simoleons", delta: reward.simoleons })
  }
  if (reward.cityCash) {
    state = addCurrency(state, "cityCash", reward.cityCash, `Keyed reward ${reward.id}`, now, idempotencyKey, "keyed_reward").state
    lines.push({ resource: "cityCash", delta: reward.cityCash })
  }
  for (const [id, qty] of Object.entries(reward.specialItems ?? {}) as [SpecialItemId, number][]) {
    state = addSpecialItem(state, id, qty, `Keyed reward ${reward.id}`, now, idempotencyKey).state
    lines.push({ resource: id, delta: qty })
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey), lines, reward }
}

// ---------------------------------------------------------------------------
// storage and land expansion items (Req 16.5 to 16.8)

/** Use one Storage_Expansion_Item: deducts it and adds STORAGE_EXPANSION.amountPerUse capacity. */
export function useStorageExpansion(city: CityState, now: number, idempotencyKey?: string): StoreResult<{ capacityAdded: number }> {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate && duplicate.ok) return { ok: true, state: duplicate.state, lines: [], capacityAdded: 0 }
  const used = Math.max(0, Math.floor(city.storageExpansionsUsed ?? 0))
  if (used >= STORAGE_EXPANSION.maxUses) return fail("limit_reached", "This city cannot take more storage expansions.")
  const spent = spendSpecialItem(city, "storage_expansion", 1, "Used Storage Expansion", now, idempotencyKey)
  if (!spent.ok) return spent
  return {
    ok: true,
    state: withIdempotencyKey({ ...spent.state, storageExpansionsUsed: used + 1 }, idempotencyKey),
    lines: [{ resource: "storage_expansion", delta: -1 }],
    capacityAdded: STORAGE_EXPANSION.amountPerUse,
  }
}

/** Use one Land_Expansion_Item on a locked Plot that is adjacent to an unlocked Plot. */
export function useLandExpansion(city: CityState, plotId: string, now: number, idempotencyKey?: string): StoreResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate && duplicate.ok) return { ok: true, state: duplicate.state, lines: [] }
  if (!plotById(plotId)) return fail("not_found", "Unknown plot.")
  if (isPlotUnlocked(city, plotId)) return fail("invalid_state", "That plot is already unlocked.")
  if (!adjacentUnlockedPlot(city, plotId)) return fail("invalid_state", "Choose a plot that shares an edge with your unlocked land.")
  const spent = spendSpecialItem(city, "land_expansion", 1, `Unlocked ${plotId}`, now, idempotencyKey)
  if (!spent.ok) return spent
  return {
    ok: true,
    state: withIdempotencyKey({ ...spent.state, unlockedPlots: [...spent.state.unlockedPlots, plotId] }, idempotencyKey),
    lines: [{ resource: "land_expansion", delta: -1 }],
  }
}
