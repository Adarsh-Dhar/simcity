// Property tests for the Premium_Store and Regional_Currency.
// Validates: Requirements 17.3, 17.4, 17.6, 17.8, 17.9
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { REGIONAL_EXCHANGE, SPECIAL_ITEMS, STORE_ITEMS, type SpecialItemId } from "./config"
import { createInitialCity } from "./engine"
import { OFFICIAL_REGIONS } from "./regions.catalogue"
import { creditRegionalCurrency, exchangeRegionalCurrency, purchaseStoreItem, regionalCurrencyBalance, storePrice } from "./store"
import type { CityState } from "./types"

const NOW = 1_750_000_000_000
const regionIds = OFFICIAL_REGIONS.map((r) => r.id)
const regionArb = fc.constantFrom(...regionIds)
const itemArb = fc.constantFrom(...STORE_ITEMS.map((i) => i.id))

function withBalances(cityCash: number, simoleons: number, regional: Record<string, number>): CityState {
  return { ...createInitialCity("store-prop", NOW), cityCash, simoleons, regionalCurrency: regional, specialItems: {} as CityState["specialItems"] }
}

function balanceOf(city: CityState, resource: string): number {
  if (resource.startsWith("regional:")) return regionalCurrencyBalance(city, resource.slice(9))
  if (resource === "cityCash" || resource === "simoleons") return city[resource]
  return city.specialItems[resource as SpecialItemId] ?? 0
}

const regionalMapArb = fc.dictionary(regionArb, fc.integer({ min: 0, max: 50_000 }))

describe("store and regional currency properties", () => {
  // Feature: buildit-parity-completion, Property 53: Store purchase is an atomic, ledgered balance transition
  it("Property 53: purchase deducts exactly the price and grants the item, or changes nothing", () => {
    fc.assert(
      fc.property(itemArb, fc.integer({ min: 0, max: 5_000 }), fc.integer({ min: 0, max: 5_000 }), regionalMapArb, (id, cash, sims, regional) => {
        const item = STORE_ITEMS.find((i) => i.id === id)!
        const city = withBalances(cash, sims, regional)
        const price = storePrice(item)
        const before = balanceOf(city, price.resource)
        const result = purchaseStoreItem(city, id, NOW, `k-${id}`)
        if (before < price.amount) {
          expect(result.ok).toBe(false)
          expect(city.cityCash).toBe(cash)
          expect(city.simoleons).toBe(sims)
          return
        }
        expect(result.ok).toBe(true)
        if (!result.ok) return
        expect(balanceOf(result.state, price.resource)).toBe(before - price.amount)
        for (const [sid, qty] of Object.entries(item.specialItems ?? {}) as [SpecialItemId, number][]) {
          expect(result.state.specialItems[sid] ?? 0).toBe(Math.min(qty, SPECIAL_ITEMS[sid].maxHeld))
        }
        if (item.currency !== "regional") {
          const entries = result.state.ledger.filter((e) => e.resource === item.currency && e.idempotencyKey === `k-${id}`)
          expect(entries.reduce((s, e) => s + e.delta, 0)).toBe(-item.price)
        }
      }),
      { numRuns: 100 },
    )
  })

  it("Property 53: a purchase the player cannot afford leaves the state untouched", () => {
    const city = withBalances(0, 0, {})
    const result = purchaseStoreItem(city, "golden_key_1", NOW)
    expect(result.ok).toBe(false)
    expect(city.cityCash).toBe(0)
    expect(city.specialItems.golden_key ?? 0).toBe(0)
  })

  // Feature: buildit-parity-completion, Property 54: Regional currency credit is isolated per region
  it("Property 54: credit raises only the earning region by the earned amount", () => {
    fc.assert(
      fc.property(regionalMapArb, regionArb, fc.integer({ min: 1, max: 100_000 }), (regional, region, amount) => {
        const city = withBalances(0, 0, regional)
        const result = creditRegionalCurrency(city, region, amount)
        expect(result.ok).toBe(true)
        if (!result.ok) return
        for (const r of regionIds) {
          const expected = regionalCurrencyBalance(city, r) + (r === region ? amount : 0)
          expect(regionalCurrencyBalance(result.state, r)).toBe(expected)
        }
      }),
      { numRuns: 100 },
    )
  })

  // Feature: buildit-parity-completion, Property 55: Regional currency exchange respects rate and daily limit
  it("Property 55: exchange grants amount x rate and cumulative daily units never exceed the limit", () => {
    fc.assert(
      fc.property(regionArb, fc.array(fc.integer({ min: 1, max: 120 }), { minLength: 1, maxLength: 12 }), (region, requests) => {
        let city = withBalances(0, 0, { [region]: 100_000 })
        let exchanged = 0
        for (const amount of requests) {
          const result = exchangeRegionalCurrency(city, region, amount, exchanged, NOW)
          if (result.ok) {
            expect(result.simoleonsGranted).toBe(amount * REGIONAL_EXCHANGE.simoleonsPerUnit)
            expect(result.state.simoleons - city.simoleons).toBe(result.simoleonsGranted)
            exchanged += amount
            city = result.state
          } else {
            expect(exchanged + amount).toBeGreaterThan(REGIONAL_EXCHANGE.dailyLimit)
          }
          expect(exchanged).toBeLessThanOrEqual(REGIONAL_EXCHANGE.dailyLimit)
        }
      }),
      { numRuns: 100 },
    )
  })

  it("Property 55: exchange is rejected without enough regional balance", () => {
    const city = withBalances(0, 0, { [regionIds[0]]: 3 })
    expect(exchangeRegionalCurrency(city, regionIds[0], 4, 0, NOW).ok).toBe(false)
  })

  // Feature: buildit-parity-completion, Property 56: Ledger entries conserve balance changes
  it("Property 56: transaction lines equal the net balance change of every touched resource", () => {
    fc.assert(
      fc.property(itemArb, regionArb, fc.integer({ min: 1, max: 200 }), regionalMapArb, (id, region, amount, regional) => {
        const rich = withBalances(5_000, 5_000, { ...regional, [region]: 10_000 })
        const purchase = purchaseStoreItem(rich, id, NOW, `p-${id}`)
        const exchange = exchangeRegionalCurrency(rich, region, amount, 0, NOW, `x-${region}`)
        for (const r of [purchase, exchange]) {
          if (!r.ok) continue
          const resources = new Set(r.lines.map((l) => l.resource))
          for (const res of resources) {
            const sum = r.lines.filter((l) => l.resource === res).reduce((s, l) => s + l.delta, 0)
            expect(balanceOf(r.state, res) - balanceOf(rich, res)).toBe(sum)
          }
          // Untouched currencies do not move.
          for (const res of ["cityCash", "simoleons"]) {
            if (!resources.has(res)) expect(balanceOf(r.state, res)).toBe(balanceOf(rich, res))
          }
          // Persisted ledger entries for currencies match the lines.
          for (const res of ["cityCash", "simoleons"]) {
            const added = r.state.ledger.slice(rich.ledger.length).filter((e) => e.resource === res)
            const lineSum = r.lines.filter((l) => l.resource === res).reduce((s, l) => s + l.delta, 0)
            expect(added.reduce((s, e) => s + e.delta, 0)).toBe(lineSum)
          }
        }
      }),
      { numRuns: 100 },
    )
  })
})
