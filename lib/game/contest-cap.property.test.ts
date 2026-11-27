import fc from "fast-check"
import { describe, it } from "vitest"
import { creditContestPoints, WEEKLY_CONTEST_POINT_CAP } from "./contest"

// Feature: buildit-mechanics-parity-rebuild, Property 19: Weekly Contest points never exceed the sourced cap
// **Validates: Requirements 10.8**
describe("Property 19: weekly Contest points are min(sum, cap) after every completion", () => {
  it("accumulated points equal min(running sum, cap) at every step", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: WEEKLY_CONTEST_POINT_CAP * 2 }), { maxLength: 40 }), (points) => {
        let earned = 0
        let sum = 0
        for (const p of points) {
          earned += creditContestPoints(earned, p)
          sum += p
          if (earned !== Math.min(sum, WEEKLY_CONTEST_POINT_CAP)) return false
        }
        return true
      }),
      { numRuns: 200 },
    )
  })
})
