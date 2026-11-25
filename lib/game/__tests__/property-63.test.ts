// Feature: simcity-buildit-parity, Property 63: settle is idempotent at a fixed timestamp
// **Validates: Requirements 18.2**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { settle } from "../engine"
import { arbCityAt, arbDurationMs, arbTradeListing } from "../test-utils"

describe("Property 63: settle is idempotent at a fixed timestamp", () => {
  it("settle(settle(c, t).state, t).state equals settle(c, t).state", () => {
    fc.assert(
      fc.property(
        arbCityAt(),
        arbDurationMs,
        fc.array(arbTradeListing, { maxLength: 3 }),
        ({ city, now }, advance, listings) => {
          // Richer fixture: add trade listings to the generated city.
          const seeded = { ...city, tradeListings: [...city.tradeListings, ...listings] }
          const t = now + advance
          const once = settle(seeded, t).state
          const twice = settle(once, t).state
          expect(twice).toEqual(once)
        },
      ),
      { numRuns: 100 },
    )
  })
})
