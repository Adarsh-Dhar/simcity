// Citizen_Deals (Req 24). Generation is a pure function of the Account id,
// the Account level and the generation time slot, and only uses items and
// rewards defined in the Config. The generic multi-shipment Cargo system was
// removed for BuildIt parity — sea cargo is the Port / Cargo_Ship_Dock
// (lib/game/port.ts, lib/server/port.ts).

import {
  ADDED_ITEMS,
  CITIZEN_DEALS,
  SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES,
  STORABLE_IDS,
} from "./config"
import { OFFICIAL_REGIONS } from "./regions.catalogue"
import { bumpAchievement } from "./achievements"
import { addCurrency, bumpObjective, duplicateAction, gainXp, withIdempotencyKey } from "./engine"
import type { ActionResult, CitizenDeal, CityState, PlacementError, ShipmentReward, StorableId } from "./types"

type ItemQuantities = Partial<Record<StorableId, number>>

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

/** mulberry32 seeded from a string. */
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

/** Storable items available at `level` (added items unlock at their level). */
function itemPool(level: number): StorableId[] {
  const locked = new Set(ADDED_ITEMS.filter((i) => i.unlockLevel > level).map((i) => i.id as string))
  return STORABLE_IDS.filter((id) => !locked.has(id)) as StorableId[]
}

function referenceValue(items: ItemQuantities): number {
  let total = 0
  for (const [id, qty] of Object.entries(items)) total += (SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES[id as keyof typeof SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES] ?? 1) * (qty ?? 0)
  return total
}

function pickItems(
  rng: () => number,
  level: number,
  minItems: number,
  maxItems: number,
  baseMaxQty: number,
  levelsPerQty: number,
  maxQtyCap: number,
  poolOverride?: readonly StorableId[],
): ItemQuantities {
  const pool = poolOverride ? [...poolOverride] : itemPool(Math.max(1, Math.floor(level)))
  const count = Math.min(randInt(rng, minItems, maxItems), pool.length)
  const maxQty = Math.min(maxQtyCap, baseMaxQty + Math.floor(Math.max(0, level) / levelsPerQty))
  const items: ItemQuantities = {}
  for (let i = 0; i < count; i++) {
    const at = Math.floor(rng() * pool.length)
    const [id] = pool.splice(at, 1)
    items[id] = randInt(rng, 1, maxQty)
  }
  return items
}

// ---------------------------------------------------------------------------
// generation (Req 24.6, 24.8)

/** Generation time slot containing Server_Time `at`. */
export function dealSlot(at: number): number {
  return Math.floor(at / CITIZEN_DEALS.slotMs)
}

/**
 * DEVELOPMENT-ONLY simulation fixture for Citizen Deal rewards.
 * The real reward-generation algorithm is UNKNOWN (data pack
 * buildit-cityhall-citizendeals-reference-2026-11-29): there is no supported
 * value × multiplier rule, and depot max prices must NOT be substituted.
 * This fixture only keeps the deal loop playable until enough in-game
 * captures (citizen_deal_capture_template.csv) establish a repeatable rule.
 * Marked `approximation` — never treat its output as measured/verified.
 */
export const DEVELOPMENT_ONLY_CITIZEN_DEAL_REWARD_FIXTURE = {
  mode: "development_simulation" as const,
  provenance: "approximation" as const,
  authoritative: false as const,
  id: "dev-citizen-deal-reward-v1",
  /** Fraction of the items' simulated market reference value paid as Simoleons. */
  fractionOfReferenceValue: 1.0,
} as const

/** Region currency context for a satellite City (capital deals pay Simoleons). */
function dealCurrencyFor(city: CityState): { currency: "simoleons" | "regional_simoleons"; regionalCurrencyId: string | null } {
  const region = OFFICIAL_REGIONS.find((r) => r.id === city.satelliteTheme)
  return region ? { currency: "regional_simoleons", regionalCurrencyId: region.currency.id } : { currency: "simoleons", regionalCurrencyId: null }
}

/** True outside production builds; deal reward fixtures are development-only until measured. */
function citizenDealFixturesEnabled(): boolean {
  return process.env.NODE_ENV !== "production"
}

/** The Citizen_Deals offered in generation slot `slot`. Pure. */
export function generateDeals(
  accountId: string,
  level: number,
  slot: number,
  region?: { currency: "simoleons" | "regional_simoleons"; regionalCurrencyId: string | null; heldItemIds?: readonly StorableId[] },
): CitizenDeal[] {
  const pay = region ?? { currency: "simoleons" as const, regionalCurrencyId: null }
  // single_player_observation (reddit-regional-deals-2023): regional offers
  // draw only from items held in that region's inventory, and only one offer
  // is active per region at a time. Low confidence — pending captures.
  const isRegional = pay.currency === "regional_simoleons"
  const dealCount = isRegional ? 1 : CITIZEN_DEALS.perSlot
  const deals: CitizenDeal[] = []
  for (let index = 0; index < dealCount; index++) {
    const rng = rngFor(`deal|${accountId}|${level}|${slot}|${index}`)
    const items = pickItems(rng, level, CITIZEN_DEALS.minItems, CITIZEN_DEALS.maxItems, CITIZEN_DEALS.baseMaxQty, CITIZEN_DEALS.levelsPerQty, CITIZEN_DEALS.maxQtyCap, isRegional ? pay.heldItemIds : undefined)
    if (isRegional && Object.keys(items).length === 0) break
    const value = referenceValue(items)
    // Real deal rewards are unmeasured: outside development builds the offer
    // reports a null reward instead of the approximation fixture.
    const offeredAmount = citizenDealFixturesEnabled()
      ? Math.max(1, Math.floor(value * DEVELOPMENT_ONLY_CITIZEN_DEAL_REWARD_FIXTURE.fractionOfReferenceValue))
      : undefined
    const qty = Object.values(items).reduce((a, b) => a + (b ?? 0), 0)
    deals.push({
      id: `deal-${slot}-${index}`,
      index,
      slot,
      items,
      reward: { simoleons: offeredAmount ?? 0, xp: Math.max(1, Math.floor(value * CITIZEN_DEALS.xpPerValue)) },
      expiresAt: (slot + 1) * CITIZEN_DEALS.slotMs,
      // Offer-instance fields. Reward algorithm status: unknown — the
      // DEVELOPMENT_ONLY_CITIZEN_DEAL_REWARD_FIXTURE is a development
      // placeholder (approximation, authoritative: false), not the real rule.
      itemId: Object.keys(items)[0] as StorableId | undefined,
      quantity: qty,
      currency: pay.currency,
      offeredAmount,
      regionalCurrencyId: pay.regionalCurrencyId,
      status: "pending",
      createdAt: slot * CITIZEN_DEALS.slotMs,
      acceptedAt: null,
      declinedAt: null,
      generationProvenance: "test_fixture",
      rewardFixtureId: DEVELOPMENT_ONLY_CITIZEN_DEAL_REWARD_FIXTURE.id,
    })
  }
  return deals
}

// ---------------------------------------------------------------------------
// maintenance (Req 24.6, 24.8)

/** Offers the Citizen_Deals of the current slot; a new slot replaces the previous deals. */
export function refreshDeals(city: CityState, now: number): CityState {
  const slot = dealSlot(now)
  if (city.citizenDealsSlot === slot && city.citizenDeals) return city
  // community_reference: citizen deals are inactive during an Epic Project.
  const epicActive = Object.values(city.epicProjects ?? {}).some((p) => p.startedAt != null && p.completedAt == null)
  if (epicActive) return city
  const currency = dealCurrencyFor(city)
  const heldItemIds = (Object.keys(city.inventory) as StorableId[]).filter((id) => (city.inventory[id] ?? 0) > 0)
  return {
    ...city,
    citizenDealsSlot: slot,
    citizenDeals: generateDeals(city.id, city.level, slot, { ...currency, heldItemIds }),
  }
}

// ---------------------------------------------------------------------------
// actions

function fail(code: PlacementError["code"], message: string, missingInputs?: Record<string, number>): ActionResult {
  return { ok: false, error: missingInputs ? { code, message, missingInputs } : { code, message } }
}

function missingOf(city: CityState, items: ItemQuantities): Record<string, number> {
  const missing: Record<string, number> = {}
  for (const [id, qty] of Object.entries(items)) {
    const held = city.inventory[id as StorableId] ?? 0
    if (held < (qty ?? 0)) missing[id] = (qty ?? 0) - held
  }
  return missing
}

function consume(city: CityState, items: ItemQuantities): CityState {
  const inventory = { ...city.inventory }
  for (const [id, qty] of Object.entries(items)) inventory[id as StorableId] = (inventory[id as StorableId] ?? 0) - (qty ?? 0)
  return { ...city, inventory }
}

function grant(city: CityState, reward: ShipmentReward, reason: string, now: number, key?: string): CityState {
  let state = addCurrency(city, "simoleons", reward.simoleons, reason, now, key, "currency_award").state
  if (reward.cityCash) state = addCurrency(state, "cityCash", reward.cityCash, reason, now, key, "currency_award").state
  if (reward.xp) state = gainXp(state, reward.xp, now).state
  return state
}

/** Refreshes the Citizen_Deals of a settled City (idempotent). */
export function refreshCargoAndDeals(city: CityState, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  return { ok: true, state: withIdempotencyKey(refreshDeals(city, now), idempotencyKey) }
}

export function completeCitizenDeal(city: CityState, dealId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const stored = city.citizenDeals?.find((d) => d.id === dealId)
  if (stored && !stored.completed && stored.status !== "declined" && stored.expiresAt <= now) {
    return fail("expired", "That deal has expired.")
  }
  const refreshed = refreshDeals(city, now)
  const deal = refreshed.citizenDeals?.find((d) => d.id === dealId)
  if (!deal) return fail("not_found", "Deal not found.")
  if (deal.completed || deal.status === "accepted" || deal.status === "declined") {
    return fail("already_settled", "That deal is already completed.")
  }
  if (deal.status === "expired" || deal.expiresAt <= now) return fail("expired", "That deal has expired.")
  const missing = missingOf(refreshed, deal.items)
  if (Object.keys(missing).length > 0) return fail("insufficient_input", "Not enough items for this deal.", missing)

  let state = consume(refreshed, deal.items)
  const regional = deal.currency === "regional_simoleons" && deal.regionalCurrencyId
  const payout = regional ? { ...deal.reward, simoleons: 0 } : deal.reward
  state = grant(state, payout, "Citizen deal reward", now, idempotencyKey)
  if (regional) {
    const key = deal.regionalCurrencyId!
    const amount = deal.offeredAmount ?? deal.reward.simoleons
    state = {
      ...state,
      regionalCurrency: { ...(state.regionalCurrency ?? {}), [key]: (state.regionalCurrency?.[key] ?? 0) + amount },
    }
  }
  state = {
    ...state,
    citizenDeals: (state.citizenDeals ?? []).map((d) =>
      d.id === dealId ? { ...d, completed: true, status: "accepted" as const, acceptedAt: now } : d,
    ),
    citizenDealsCompleted: (state.citizenDealsCompleted ?? 0) + 1,
  }
  state = bumpAchievement(state, "citizen_deals", 1)
  state = bumpObjective(state, "complete_deal", 1)
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

/** Decline a pending Citizen Deal offer. Idempotent; never touches inventory or currency. */
export function declineCitizenDeal(city: CityState, dealId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const refreshed = refreshDeals(city, now)
  const deal = refreshed.citizenDeals?.find((d) => d.id === dealId)
  if (!deal) return fail("not_found", "Deal not found.")
  if (deal.status === "declined") return { ok: true, state: city }
  if (deal.completed || deal.status === "accepted" || deal.status === "expired" || deal.expiresAt <= now) {
    return fail("invalid_state", "That deal can no longer be declined.")
  }
  const state = {
    ...refreshed,
    citizenDeals: (refreshed.citizenDeals ?? []).map((d) =>
      d.id === dealId ? { ...d, status: "declined" as const, declinedAt: now } : d,
    ),
  }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}
