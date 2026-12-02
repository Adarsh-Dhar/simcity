// Economic focus, technology tree, municipal exchange and the engine hooks that apply them.
import { describe, expect, it } from "vitest"
import { FACTORY_RECIPES, MARKET } from "../config"
import { chooseEconomicFocus, municipalDailyCap, municipalQuote, municipalRemainingToday, municipalTrade, startTech } from "../economy"
import { ECONOMY, FOCUS_DEFS, MUNICIPAL, TECH_DEFS } from "../economy.catalogue"
import { completedTechIds, economyModifiers, sellFeeFractionFor } from "../economyModifiers"
import { createInitialCity, settle, startFactoryJob, storageFree } from "../engine"
import type { Building, CityState } from "../types"
import { BASE_TIME, freshCity } from "../test-utils"

const HOUR = 3_600_000
const T0 = BASE_TIME + 10_000
const rich = (over: Partial<CityState> = {}): CityState => ({ ...freshCity("eco", BASE_TIME), level: 20, simoleons: 1_000_000, ...over })
const must = (r: { ok: boolean; state?: CityState; error?: { message: string } }): CityState => {
  if (!r.ok || !r.state) throw new Error(r.error?.message ?? "action failed")
  return r.state
}

describe("economic focus", () => {
  it("is locked below the unlock level", () => {
    const r = chooseEconomicFocus(rich({ level: ECONOMY.focusUnlockLevel - 1 }), "commerce", T0)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error.code).toBe("locked")
  })
  it("the first choice is free, a change costs the fee and waits for the cooldown", () => {
    const first = must(chooseEconomicFocus(rich(), "commerce", T0, "k1"))
    expect(first.economicFocus).toBe("commerce")
    expect(first.simoleons).toBe(1_000_000)
    const tooSoon = chooseEconomicFocus(first, "agriculture", T0 + HOUR)
    expect(tooSoon.ok).toBe(false)
    if (!tooSoon.ok) expect(tooSoon.error.code).toBe("limit_reached")
    const later = must(chooseEconomicFocus(first, "agriculture", T0 + ECONOMY.focusChangeCooldownMs + 1))
    expect(later.economicFocus).toBe("agriculture")
    expect(later.simoleons).toBe(1_000_000 - ECONOMY.focusChangeFee)
    const same = chooseEconomicFocus(later, "agriculture", T0 + 2 * ECONOMY.focusChangeCooldownMs)
    expect(same.ok).toBe(false)
  })
  it("a change the player cannot afford changes nothing", () => {
    const first = must(chooseEconomicFocus(rich(), "commerce", T0))
    const poor = { ...first, simoleons: 10 }
    const r = chooseEconomicFocus(poor, "logistics", T0 + ECONOMY.focusChangeCooldownMs + 1)
    expect(r.ok).toBe(false)
    expect(poor.economicFocus).toBe("commerce")
  })
  it("a repeated idempotency key does not charge twice", () => {
    const first = must(chooseEconomicFocus(rich(), "commerce", T0, "a"))
    const t = T0 + ECONOMY.focusChangeCooldownMs + 1
    const once = must(chooseEconomicFocus(first, "logistics", t, "b"))
    const twice = must(chooseEconomicFocus(once, "logistics", t, "b"))
    expect(twice.simoleons).toBe(once.simoleons)
  })
})

describe("technology tree", () => {
  it("needs the level, the lower tier and funds; runs one research at a time", () => {
    expect(startTech(rich({ level: 5 }), "agriculture_1", T0).ok).toBe(false)
    const t2first = startTech(rich(), "agriculture_2", T0)
    expect(t2first.ok).toBe(false)
    if (!t2first.ok) expect(t2first.error.code).toBe("locked")
    const started = must(startTech(rich(), "agriculture_1", T0))
    expect(started.simoleons).toBe(1_000_000 - TECH_DEFS.agriculture_1.cost)
    expect(started.tech?.active?.id).toBe("agriculture_1")
    const busy = startTech(started, "manufacturing_1", T0 + 1000)
    expect(busy.ok).toBe(false)
    expect(startTech(rich({ simoleons: 1 }), "agriculture_1", T0).ok).toBe(false)
  })
  it("completes by time and then unlocks the next tier and counts toward modifiers", () => {
    const started = must(startTech(rich(), "commercial_1", T0))
    expect(completedTechIds(started, T0 + 1000)).toEqual([])
    const after = T0 + TECH_DEFS.commercial_1.durationMs + 1
    expect(completedTechIds(started, after)).toEqual(["commercial_1"])
    expect(economyModifiers(started, T0 + 1000).tax).toBe(0)
    expect(economyModifiers(started, after).tax).toBeCloseTo(0.02)
    const next = must(startTech(started, "commercial_2", after))
    expect(next.tech?.done).toEqual(["commercial_1"])
    expect(startTech(next, "commercial_1", after + 1).ok).toBe(false)
  })
  it("effects stack but fees and craft time are capped", () => {
    const all = { economicFocus: "logistics" as const, tech: { done: Object.keys(TECH_DEFS), active: null } }
    const m = economyModifiers(all, T0)
    expect(m.craftTime).toBeLessThanOrEqual(ECONOMY.maxCraftTimeReduction)
    expect(sellFeeFractionFor(m)).toBeGreaterThanOrEqual(ECONOMY.minSellFee)
    expect(sellFeeFractionFor(economyModifiers({}, T0))).toBe(MARKET.sellFeeFraction)
    expect(sellFeeFractionFor(economyModifiers({ economicFocus: "commerce" }, T0))).toBeLessThan(MARKET.sellFeeFraction)
  })
})

describe("municipal exchange", () => {
  const withStock = (over: Partial<CityState["inventory"]> = {}): CityState => {
    const c = rich()
    return { ...c, inventory: { ...c.inventory, ...over } }
  }
  it("pays less than reference when selling, charges more when buying, and a round trip loses money", () => {
    const sell = municipalQuote("sell", "metal", 10)
    const buy = municipalQuote("buy", "metal", 10)
    expect(sell.net).toBeLessThan(sell.gross)
    expect(sell.fee).toBeGreaterThan(0)
    expect(buy.net).toBeGreaterThan(sell.net)
  })
  it("sells goods for the quoted amount and updates inventory and the daily volume", () => {
    const city = withStock({ metal: 20 })
    const q = municipalQuote("sell", "metal", 5)
    const after = must(municipalTrade(city, "sell", "metal", 5, T0, "s1"))
    expect(after.inventory.metal).toBe(15)
    expect(after.simoleons).toBe(city.simoleons + q.net)
    expect(after.municipalDaily?.volume).toBe(q.gross)
  })
  it("buys goods for the quoted price and respects storage", () => {
    const city = withStock({ metal: 0 })
    const q = municipalQuote("buy", "metal", 3)
    const after = must(municipalTrade(city, "buy", "metal", 3, T0))
    expect(after.inventory.metal).toBe(3)
    expect(after.simoleons).toBe(city.simoleons - q.net)
    const free = storageFree(city, T0)
    const nearlyFull = { ...city, inventory: { ...city.inventory, metal: free - 1 } }
    const r = municipalTrade(nearlyFull, "buy", "metal", 3, T0)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error.code).toBe("storage_full")
  })
  it("rejects selling more than held, unknown items and bad quantities", () => {
    const city = withStock({ metal: 2 })
    expect(municipalTrade(city, "sell", "metal", 3, T0).ok).toBe(false)
    expect(municipalTrade(city, "sell", "not_an_item", 1, T0).ok).toBe(false)
    expect(municipalTrade(city, "sell", "metal", 0, T0).ok).toBe(false)
    expect(municipalTrade(city, "sell", "metal", 1.5, T0).ok).toBe(false)
  })
  it("enforces the daily limit across buying and selling and resets the next UTC day", () => {
    const city = withStock({ metal: 5000 })
    const cap = municipalDailyCap(city.level)
    expect(cap).toBe(MUNICIPAL.dailyCapBase + MUNICIPAL.dailyCapPerLevel * city.level)
    const unit = municipalQuote("sell", "metal", 1).gross
    const qty = Math.floor(cap / unit)
    const spent = must(municipalTrade(city, "sell", "metal", qty, T0))
    expect(municipalRemainingToday(spent, T0)).toBeLessThan(unit)
    const over = municipalTrade(spent, "sell", "metal", 1, T0 + 1000)
    expect(over.ok).toBe(false)
    if (!over.ok) expect(over.error.code).toBe("limit_reached")
    const bought = municipalTrade(spent, "buy", "metal", 1, T0 + 1000)
    expect(bought.ok).toBe(false)
    const nextDay = T0 + 24 * HOUR
    expect(municipalRemainingToday(spent, nextDay)).toBe(cap)
    expect(municipalTrade(spent, "sell", "metal", 1, nextDay).ok).toBe(true)
  })
  it("cannot be used to mint Simoleons: total gain in a day is bounded by the cap", () => {
    const city = withStock({ metal: 100_000 })
    let c = city
    for (let i = 0; i < 50; i++) {
      const r = municipalTrade(c, "sell", "metal", 50, T0 + i)
      if (r.ok) c = r.state
    }
    expect(c.simoleons - city.simoleons).toBeLessThanOrEqual(municipalDailyCap(city.level))
  })
  it("a repeated idempotency key is applied once", () => {
    const city = withStock({ metal: 10 })
    const once = must(municipalTrade(city, "sell", "metal", 2, T0, "dup"))
    const twice = must(municipalTrade(once, "sell", "metal", 2, T0, "dup"))
    expect(twice.inventory.metal).toBe(once.inventory.metal)
    expect(twice.simoleons).toBe(once.simoleons)
  })
})

describe("engine hooks", () => {
  const building = (type: string, extra: Partial<Building> = {}): Building => ({
    id: "b-1",
    type,
    x: 0,
    y: 0,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: false,
    jobs: [],
    ...extra,
  })
  const cityWith = (b: Building, focus?: CityState["economicFocus"]): CityState => ({
    ...createInitialCity("hook", BASE_TIME),
    level: 99,
    buildings: [b],
    pendingTaxes: 0,
    taxCarry: 0,
    lastSettledAt: BASE_TIME,
    ...(focus ? { economicFocus: focus } : {}),
  })
  const jobMs = (type: string, focus?: CityState["economicFocus"]): number => {
    const recipe = FACTORY_RECIPES[type].recipes[0].id
    const started = must(startFactoryJob(cityWith(building(type), focus), "b-1", recipe, T0))
    const job = started.buildings[0].jobs[0]
    return job.endsAt - job.startedAt
  }
  it("agriculture shortens seed factory jobs but not metal; manufacturing shortens both; commerce neither", () => {
    const seed = jobMs("seed_factory")
    const metal = jobMs("metal_factory")
    expect(jobMs("seed_factory", "agriculture")).toBeLessThan(seed)
    expect(jobMs("metal_factory", "agriculture")).toBe(metal)
    expect(jobMs("seed_factory", "manufacturing")).toBeLessThan(seed)
    expect(jobMs("metal_factory", "manufacturing")).toBeLessThan(metal)
    expect(jobMs("metal_factory", "logistics")).toBeLessThan(metal)
    expect(jobMs("seed_factory", "commerce")).toBe(seed)
    expect(jobMs("seed_factory", "agriculture")).toBeCloseTo(seed * (1 - FOCUS_DEFS.agriculture.effects.speed!.seeds), -2)
  })
  it("a finished technology speeds up factory jobs", () => {
    const base = jobMs("metal_factory")
    const city: CityState = { ...cityWith(building("metal_factory")), tech: { done: ["manufacturing_1", "manufacturing_2"], active: null } }
    const recipe = FACTORY_RECIPES.metal_factory.recipes[0].id
    const job = must(startFactoryJob(city, "b-1", recipe, T0)).buildings[0].jobs[0]
    expect(job.endsAt - job.startedAt).toBeLessThan(base)
  })
  it("commerce focus and environmental technology raise collected taxes", () => {
    const zone = building("residential_zone", { residents: 60, tier: "residential_zone" })
    const taxes = (over: Partial<CityState>): number => settle({ ...cityWith(zone), ...over }, BASE_TIME + 5 * HOUR).state.pendingTaxes
    const plain = taxes({})
    expect(plain).toBeGreaterThan(0)
    expect(taxes({ economicFocus: "commerce" })).toBeGreaterThan(plain)
    expect(taxes({ tech: { done: ["environmental_1", "environmental_2", "environmental_3"], active: null } })).toBeGreaterThan(plain)
    expect(taxes({ economicFocus: "agriculture" })).toBe(plain)
  })
})
