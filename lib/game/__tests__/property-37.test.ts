import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { CITY_CASH_REWARDS, CURRENCY } from "../config"
import { addCurrency } from "../engine"
import { arbTimestamp, freshCity } from "../test-utils"
import type { Currency } from "../types"

// Feature: simcity-buildit-parity, Property 37: Currency awards credit exactly the configured amount, clamped at the cap, with a matching Ledger entry
// **Validates: Requirements 12.2, 12.3**

const KINDS = ["currency_award", "objective_reward", "taxes", "collection"] as const
const configured = [CITY_CASH_REWARDS.levelUp, CITY_CASH_REWARDS.objective, CITY_CASH_REWARDS.achievementTier]

describe("Property 37: currency awards", () => {
  it("credits exactly the amount, clamps at the cap, and records the credited amount in the Ledger", () => {
    fc.assert(
      fc.property(
        fc.constantFrom<Currency>("simoleons", "cityCash"),
        fc.oneof(
          fc.integer({ min: 0, max: CURRENCY.cap }),
          fc.integer({ min: CURRENCY.cap - 50, max: CURRENCY.cap }),
        ),
        fc.oneof(fc.integer({ min: 0, max: 100_000 }), fc.constantFrom(...configured), fc.integer({ min: 0, max: CURRENCY.cap })),
        fc.constantFrom(...KINDS),
        arbTimestamp,
        (currency, balance, amount, kind, now) => {
          const base = { ...freshCity(), [currency]: balance }
          const { state, entry } = addCurrency(base, currency, amount, "test award", now, undefined, kind)

          const expected = Math.min(balance + amount, CURRENCY.cap)
          expect(state[currency]).toBe(expected)
          expect(state[currency]).toBeLessThanOrEqual(CURRENCY.cap)

          if (balance + amount <= CURRENCY.cap) expect(state[currency] - balance).toBe(amount)

          const last = state.ledger[state.ledger.length - 1]
          expect(state.ledger.length).toBe(base.ledger.length + 1)
          expect(last).toEqual(entry)
          expect(last.resource).toBe(currency)
          expect(last.kind).toBe(kind)
          expect(last.delta).toBe(expected - balance)
          expect(last.delta).toBe(Math.min(amount, CURRENCY.cap - balance))
          expect(last.balance).toBe(expected)
        },
      ),
      { numRuns: 200 },
    )
  })
})
