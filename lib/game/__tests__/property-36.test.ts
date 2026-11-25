import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { CURRENCY } from "../config"
import { addCurrency, spendCurrency } from "../engine"
import { applyCityAction, arbCityAction, arbCityAt } from "../test-utils"
import type { CityState } from "../types"

// Feature: simcity-buildit-parity, Property 36: Currency balances stay within configured bounds
// **Validates: Requirements 12.1**

const arbBalance = fc.oneof(
  fc.integer({ min: 0, max: 100_000 }),
  fc.integer({ min: CURRENCY.cap - 5_000, max: CURRENCY.cap }),
  fc.constant(0),
  fc.constant(CURRENCY.cap),
)

function expectInBounds(city: CityState) {
  for (const v of [city.simoleons, city.cityCash]) {
    expect(Number.isInteger(v)).toBe(true)
    expect(v).toBeGreaterThanOrEqual(0)
    expect(v).toBeLessThanOrEqual(CURRENCY.cap)
  }
}

describe("Property 36: currency bounds", () => {
  it("Simoleons and City Cash stay integers in [0, cap] across action sequences", () => {
    fc.assert(
      fc.property(
        arbCityAt(15),
        arbBalance,
        arbBalance,
        fc.array(arbCityAction, { maxLength: 25 }),
        (start, simoleons, cityCash, actions) => {
          let city: CityState = { ...start.city, simoleons, cityCash }
          let now = start.now
          expectInBounds(city)
          for (const action of actions) {
            now += action.kind === "advance" ? action.ms : 1000
            city = applyCityAction(city, action, now)
            expectInBounds(city)
          }
        },
      ),
      { numRuns: 100 },
    )
  })

  it("direct credits and debits never leave the bounds", () => {
    fc.assert(
      fc.property(
        arbBalance,
        fc.constantFrom("simoleons" as const, "cityCash" as const),
        fc.integer({ min: 0, max: 2_000_000_000 }),
        fc.boolean(),
        (balance, currency, amount, credit) => {
          const base = { ...(arbCityBase()), [currency]: balance } as CityState
          const state = credit
            ? addCurrency(base, currency, amount, "t", 0).state
            : (() => {
                const r = spendCurrency(base, currency, amount, "construction_cost", "t", 0)
                return r.ok ? r.state : base
              })()
          expect(Number.isInteger(state[currency])).toBe(true)
          expect(state[currency]).toBeGreaterThanOrEqual(0)
          expect(state[currency]).toBeLessThanOrEqual(CURRENCY.cap)
        },
      ),
      { numRuns: 100 },
    )
  })
})

function arbCityBase(): CityState {
  return fc.sample(arbCityAt(0), 1)[0].city
}
