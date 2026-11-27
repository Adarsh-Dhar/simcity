// Feature: buildit-mechanics-parity-rebuild, Property 22: Mid-week festival-end reroll clamp
// **Validates: Requirements 11.7**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { clampRerollsAtSeasonEnd, rerollsPerWeek } from "./contest"

describe("Property 22: Mid-week festival-end reroll clamp", () => {
  it("equals max(0, min(remaining, standard - used))", () => {
    const standard = rerollsPerWeek(false)
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100 }), fc.integer({ min: 0, max: 100 }), (remaining, used) => {
        const out = clampRerollsAtSeasonEnd(remaining, used)
        expect(out).toBe(Math.max(0, Math.min(remaining, standard - used)))
        expect(out).toBeGreaterThanOrEqual(0)
        expect(out).toBeLessThanOrEqual(remaining)
      }),
      { numRuns: 200 },
    )
  })
})
