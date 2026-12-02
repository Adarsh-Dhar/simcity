import { MARKET } from "./config"
import { ECONOMY, FOCUS_DEFS, TECH_DEFS, type EconomyEffects, type EconomicFocusId } from "./economy.catalogue"

/** Pure, dependency-free reading of a City's focus and technologies (safe for the engine to import). */
export interface EconomyState {
  economicFocus?: EconomicFocusId
  tech?: { done: string[]; active: { id: string; endsAt: number } | null }
}

export interface EconomyModifiers {
  speed: Record<string, number>
  craftTime: number
  tax: number
  feeReduction: number
  maintenance: number
  linkCost: number
  linkSlots: number
}

/** Technologies that count as researched at `now` (the active one counts once its timer has run out). */
export function completedTechIds(city: EconomyState, now: number): string[] {
  const done = city.tech?.done ?? []
  const active = city.tech?.active
  return active && active.endsAt <= now && !done.includes(active.id) ? [...done, active.id] : [...done]
}

export function economyModifiers(city: EconomyState, now: number): EconomyModifiers {
  const sources: EconomyEffects[] = []
  if (city.economicFocus && FOCUS_DEFS[city.economicFocus]) sources.push(FOCUS_DEFS[city.economicFocus].effects)
  for (const id of completedTechIds(city, now)) if (TECH_DEFS[id]) sources.push(TECH_DEFS[id].effects)
  const mods: EconomyModifiers = { speed: {}, craftTime: 0, tax: 0, feeReduction: 0, maintenance: 0, linkCost: 0, linkSlots: 0 }
  for (const e of sources) {
    for (const [r, v] of Object.entries(e.speed ?? {})) mods.speed[r] = (mods.speed[r] ?? 0) + v
    mods.craftTime += e.craftTime ?? 0
    mods.tax += e.tax ?? 0
    mods.feeReduction += e.feeReduction ?? 0
    mods.maintenance += e.maintenance ?? 0
    mods.linkCost += e.linkCost ?? 0
    mods.linkSlots += e.linkSlots ?? 0
  }
  mods.craftTime = Math.min(ECONOMY.maxCraftTimeReduction, mods.craftTime)
  mods.maintenance = Math.min(ECONOMY.maxMaintenanceReduction, mods.maintenance)
  mods.linkCost = Math.min(0.9, mods.linkCost)
  return mods
}

/** The seller fee fraction for a City with these modifiers (never below ECONOMY.minSellFee). */
export function sellFeeFractionFor(mods: Pick<EconomyModifiers, "feeReduction">): number {
  return Math.max(ECONOMY.minSellFee, MARKET.sellFeeFraction - mods.feeReduction)
}
