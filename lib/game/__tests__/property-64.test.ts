// Feature: simcity-buildit-parity, Property 64: settle is confluent across intermediate timestamps
// **Validates: Requirements 18.3**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { settle } from "../engine"
import { SIMULATION } from "../config"
import { arbCityAt } from "../test-utils"

// The offline cap (SIMULATION.settleCapHours) intentionally truncates a single long settle,
// so confluence is only expected while t2 - city.lastSettledAt stays within the cap.
const CAP_MS = SIMULATION.settleCapHours * 3600 * 1000
const arbWithinCap = fc.integer({ min: 0, max: CAP_MS })

describe("Property 64: settle is confluent across intermediate timestamps", () => {
  it("settle(settle(c, t1), t2) equals settle(c, t2) for t1 <= t2", () => {
    fc.assert(
      fc.property(arbCityAt(), arbWithinCap, arbWithinCap, ({ city }, a, b) => {
        const t1 = city.lastSettledAt + Math.min(a, b)
        const t2 = city.lastSettledAt + Math.max(a, b)
        const direct = settle(city, t2).state
        const stepped = settle(settle(city, t1).state, t2).state
        expect(stepped).toEqual(direct)
      }),
      { numRuns: 100 },
    )
  })
})
