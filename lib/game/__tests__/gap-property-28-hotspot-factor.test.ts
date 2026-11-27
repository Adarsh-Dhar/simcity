import { describe, it, expect } from "vitest"
import fc from "fast-check"
import { hotSpotBonusFactor } from "../specializations"

// Feature: buildit-parity-gap-closure, Property 28: Hot Spot bonus factor is increasing in level
// **Validates: Requirements 10.6**
describe("Feature: buildit-parity-gap-closure, Property 28: Hot Spot bonus factor is increasing in level", () => {
  it("is strictly increasing across levels", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 10 }), fc.integer({ min: 1, max: 10 }), (a, b) => {
        const [lo, hi] = a < b ? [a, b] : [b, a]
        fc.pre(lo < hi)
        expect(hotSpotBonusFactor(hi)).toBeGreaterThan(hotSpotBonusFactor(lo))
      }),
      { numRuns: 100 },
    )
  })

  it("level 10 exceeds level 1", () => {
    expect(hotSpotBonusFactor(10)).toBeGreaterThan(hotSpotBonusFactor(1))
  })
})
