// Feature: buildit-mechanics-parity-rebuild, Property 17: Mass_Transit_Rank equals the count of reached thresholds
// Validates: Requirement 5.2
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { rankForProgress } from "./massTransit"
import { MAX_RANK, RANK_THRESHOLDS } from "./massTransit.catalogue"

/** Reference: base rank 1 plus the number of thresholds the progress has reached. */
function referenceRank(progress: number): number {
  return 1 + RANK_THRESHOLDS.filter((t) => progress >= t).length
}

describe("Property 17: Mass_Transit_Rank equals the count of reached thresholds", () => {
  it("matches the reference implementation for any non-negative progress", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100_000 }), (p) => {
        expect(rankForProgress(p)).toBe(referenceRank(p))
        expect(rankForProgress(p)).toBeLessThanOrEqual(MAX_RANK)
      }),
      { numRuns: 200 },
    )
  })

  it("is correct at and around every threshold, and monotonic", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: RANK_THRESHOLDS.length - 1 }), fc.integer({ min: 0, max: 5_000 }), (i, extra) => {
        const t = RANK_THRESHOLDS[i]
        expect(rankForProgress(t)).toBe(referenceRank(t))
        expect(rankForProgress(t - 1)).toBe(referenceRank(t - 1))
        expect(rankForProgress(t + extra)).toBeGreaterThanOrEqual(rankForProgress(t))
      }),
      { numRuns: 100 },
    )
  })
})
