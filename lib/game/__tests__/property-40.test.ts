// Feature: simcity-buildit-parity, Property 40: Legacy `coins` save migration is correct for both valid and invalid values
// **Validates: Requirements 12.11, 12.12**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { MESSAGES, migrateCity, type SavedCity } from "../../accounts"
import { CURRENCY } from "../config"
import { createInitialCity } from "../engine"

function legacySave(coins: unknown, v: number): SavedCity {
  const city = createInitialCity("legacy", 1_700_000_000_000) as unknown as Record<string, unknown>
  delete city.simoleons
  city.coins = coins
  return { city: city as unknown as SavedCity["city"], v }
}

const arbVersion = fc.integer({ min: 1, max: 4 })
const arbValid = fc.integer({ min: 0, max: 1_000_000_000 })
const arbInvalid = fc.oneof(
  fc.integer({ min: -1_000_000, max: -1 }),
  fc.double({ noInteger: true, noNaN: true, noDefaultInfinity: true }).filter((n) => !Number.isInteger(n)),
  fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY),
  fc.string(),
  fc.constantFrom(null, undefined, true, false),
  fc.array(fc.integer(), { maxLength: 3 }),
  fc.record({ a: fc.integer() }),
)

describe("Property 40: legacy coins migration", () => {
  it("carries a valid non-negative integer coins value into simoleons without a message", () => {
    fc.assert(
      fc.property(arbValid, arbVersion, (coins, v) => {
        const { saved, messages } = migrateCity(legacySave(coins, v))
        expect(saved.city.simoleons).toBe(coins)
        expect((saved.city as unknown as Record<string, unknown>).coins).toBeUndefined()
        expect(messages).not.toContain(MESSAGES.coinsReset)
      }),
      { numRuns: 100 },
    )
  })

  it("resets an invalid coins value to the starting amount and reports it", () => {
    fc.assert(
      fc.property(arbInvalid, arbVersion, (coins, v) => {
        const { saved, messages } = migrateCity(legacySave(coins, v))
        expect(saved.city.simoleons).toBe(CURRENCY.startingSimoleons)
        expect((saved.city as unknown as Record<string, unknown>).coins).toBeUndefined()
        expect(messages).toContain(MESSAGES.coinsReset)
      }),
      { numRuns: 100 },
    )
  })
})
