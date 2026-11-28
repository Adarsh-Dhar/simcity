// Feature: buildit-parity-gap-closure, Property 33: Mayor's Pass tier functions are consistent with the threshold array
// **Validates: Requirements 12.8**

import { describe, it, expect } from "vitest"
import fc from "fast-check"
import { MAYORS_PASS_THRESHOLDS } from "../config"
import { pointsToCompleteTrack, tierForPoints } from "../mayorsPass"

const LAST = MAYORS_PASS_THRESHOLDS[MAYORS_PASS_THRESHOLDS.length - 1]

describe("Feature: buildit-parity-gap-closure, Property 33: Mayor's Pass tier functions are consistent with the threshold array", () => {
  it("threshold array has length 48 and is strictly increasing", () => {
    expect(MAYORS_PASS_THRESHOLDS).toHaveLength(48)
    for (let i = 1; i < MAYORS_PASS_THRESHOLDS.length; i++) {
      expect(MAYORS_PASS_THRESHOLDS[i]).toBeGreaterThan(MAYORS_PASS_THRESHOLDS[i - 1])
    }
  })

  it("tierForPoints(p) equals the count of thresholds <= p", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: LAST * 2 }), (p) => {
        expect(tierForPoints(p)).toBe(MAYORS_PASS_THRESHOLDS.filter((t) => t <= p).length)
      }),
      { numRuns: 200 },
    )
  })

  it("pointsToCompleteTrack is the last threshold and reaches the final tier exactly", () => {
    expect(pointsToCompleteTrack()).toBe(LAST)
    expect(tierForPoints(pointsToCompleteTrack())).toBe(MAYORS_PASS_THRESHOLDS.length)
    expect(tierForPoints(pointsToCompleteTrack() - 1)).toBe(MAYORS_PASS_THRESHOLDS.length - 1)
  })
})
