import { isStorableId, referencePrice } from "./trade"
import { addCurrency, duplicateAction, spendCurrency, storageFree, withIdempotencyKey } from "./engine"
import { ECONOMY, FOCUS_DEFS, FOCUS_IDS, MUNICIPAL, TECH_DEFS, type EconomicFocusId } from "./economy.catalogue"
import { completedTechIds } from "./economyModifiers"
import { MARKET } from "./config"
import type { ActionResult, CityState, PlacementError, StorableId } from "./types"

const fail = (code: PlacementError["code"], message: string): ActionResult => ({ ok: false, error: { code, message } })
const utcDay = (now: number): string => new Date(now).toISOString().slice(0, 10)

// ---------------------------------------------------------------------------
// Economic focus (specialization)

/** The Simoleon fee for choosing `focus` now: free the first time, ECONOMY.focusChangeFee afterwards. */
export const focusChangeCost = (city: Pick<CityState, "economicFocus">): number => (city.economicFocus ? ECONOMY.focusChangeFee : 0)

/** Choose (or, after the cooldown and for a fee, change) the City's economic focus. */
export function chooseEconomicFocus(city: CityState, focus: EconomicFocusId, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  if (!(FOCUS_IDS as readonly string[]).includes(focus)) return fail("not_found", "Unknown economic focus.")
  if (city.level < ECONOMY.focusUnlockLevel) return fail("locked", `Economic focus unlocks at level ${ECONOMY.focusUnlockLevel}.`)
  if (city.economicFocus === focus) return fail("invalid_state", `Your focus is already ${FOCUS_DEFS[focus].name}.`)
  if (city.economicFocus && city.focusChangedAt !== undefined && now < city.focusChangedAt + ECONOMY.focusChangeCooldownMs) {
    return fail("limit_reached", "You changed your focus recently. Wait for the cooldown to end.")
  }
  let state = city
  const fee = focusChangeCost(city)
  if (fee > 0) {
    const spent = spendCurrency(state, "simoleons", fee, "upgrade_cost", `Changed economic focus to ${FOCUS_DEFS[focus].name}`, now, idempotencyKey)
    if (!spent.ok) return { ok: false, error: spent.error }
    state = spent.state
  }
  return { ok: true, state: withIdempotencyKey({ ...state, economicFocus: focus, focusChangedAt: now }, idempotencyKey) }
}

// ---------------------------------------------------------------------------
// Technology tree

/** Start researching `techId`. One research runs at a time; prerequisites are the lower tiers of its branch. */
export function startTech(city: CityState, techId: string, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  const def = TECH_DEFS[techId]
  if (!def) return fail("not_found", "Unknown technology.")
  if (city.level < ECONOMY.techUnlockLevel) return fail("locked", `Research unlocks at level ${ECONOMY.techUnlockLevel}.`)
  if (city.level < def.minLevel) return fail("locked", `${def.name} needs level ${def.minLevel}.`)
  const active = city.tech?.active
  if (active && active.endsAt > now) return fail("invalid_state", "Another research is still in progress.")
  const done = completedTechIds(city, now)
  if (done.includes(techId)) return fail("invalid_state", `${def.name} is already researched.`)
  if (def.tier > 1 && !done.includes(`${def.branch}_${def.tier - 1}`)) return fail("locked", `Research ${TECH_DEFS[`${def.branch}_${def.tier - 1}`].name} first.`)
  const spent = spendCurrency(city, "simoleons", def.cost, "upgrade_cost", `Researched ${def.name}`, now, idempotencyKey)
  if (!spent.ok) return { ok: false, error: spent.error }
  const state: CityState = { ...spent.state, tech: { done, active: { id: techId, endsAt: now + def.durationMs } } }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}

// ---------------------------------------------------------------------------
// Municipal exchange (NPC fallback market)

export type MunicipalSide = "buy" | "sell"

export const municipalDailyCap = (level: number): number => MUNICIPAL.dailyCapBase + MUNICIPAL.dailyCapPerLevel * Math.max(1, level)

/** Simoleon value already traded today (0 once the UTC day has rolled over). */
export const municipalUsedToday = (city: Pick<CityState, "municipalDaily">, now: number): number =>
  city.municipalDaily && city.municipalDaily.date === utcDay(now) ? city.municipalDaily.volume : 0

export const municipalRemainingToday = (city: Pick<CityState, "municipalDaily" | "level">, now: number): number =>
  Math.max(0, municipalDailyCap(city.level) - municipalUsedToday(city, now))

/** Unit price the exchange pays (sell) or charges (buy), before the sell fee. */
export function municipalUnitPrice(itemId: StorableId, side: MunicipalSide): number {
  const ref = referencePrice(itemId)
  return Math.max(1, Math.round(ref * (side === "sell" ? 1 - MARKET.municipalExchangeSpread : 1 + MARKET.municipalExchangeSpread)))
}

export interface MunicipalQuote {
  unitPrice: number
  gross: number
  fee: number
  /** What the player receives (sell) or pays (buy). */
  net: number
}

export function municipalQuote(side: MunicipalSide, itemId: StorableId, qty: number): MunicipalQuote {
  const unitPrice = municipalUnitPrice(itemId, side)
  const gross = unitPrice * qty
  const fee = side === "sell" ? Math.floor(gross * MUNICIPAL.sellFee) : 0
  return { unitPrice, gross, fee, net: gross - fee }
}

/**
 * Buy from or sell to the municipal exchange at a worse-than-market price, with a higher fee and a daily
 * volume limit, so it keeps a lone player moving without being a source of unlimited Simoleons.
 */
export function municipalTrade(city: CityState, side: MunicipalSide, itemId: string, qty: number, now = Date.now(), idempotencyKey?: string): ActionResult {
  const duplicate = duplicateAction(city, idempotencyKey)
  if (duplicate) return duplicate
  if (side !== "buy" && side !== "sell") return fail("invalid_state", "Choose buy or sell.")
  if (!isStorableId(itemId)) return fail("not_found", "The municipal exchange does not trade that item.")
  if (!Number.isInteger(qty) || qty < 1) return fail("insufficient_input", "Choose a whole quantity of at least 1.")
  const quote = municipalQuote(side, itemId, qty)
  const remaining = municipalRemainingToday(city, now)
  if (quote.gross > remaining) return fail("limit_reached", `The exchange's daily limit leaves room for ${remaining} Simoleons of trading today.`)
  const volume = municipalUsedToday(city, now) + quote.gross
  const name = itemId.replace(/_/g, " ")
  let state: CityState
  if (side === "sell") {
    const held = city.inventory[itemId as keyof CityState["inventory"]] ?? 0
    if (held < qty) return fail("insufficient_input", `You only have ${held} ${name}.`)
    const reduced: CityState = { ...city, inventory: { ...city.inventory, [itemId]: held - qty } }
    state = addCurrency(reduced, "simoleons", quote.net, `Sold ${qty} ${name} to the municipal exchange`, now, idempotencyKey, "market_trade").state
  } else {
    if (qty > storageFree(city, now)) return fail("storage_full", "Storage is full - make room first.")
    const spent = spendCurrency(city, "simoleons", quote.net, "market_trade", `Bought ${qty} ${name} from the municipal exchange`, now, idempotencyKey)
    if (!spent.ok) return { ok: false, error: spent.error }
    const held = spent.state.inventory[itemId as keyof CityState["inventory"]] ?? 0
    state = { ...spent.state, inventory: { ...spent.state.inventory, [itemId]: held + qty } }
  }
  state = { ...state, municipalDaily: { date: utcDay(now), volume } }
  return { ok: true, state: withIdempotencyKey(state, idempotencyKey) }
}
