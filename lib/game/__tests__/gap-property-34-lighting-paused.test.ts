// Feature: buildit-parity-gap-closure, Property 34: Paused cycle lighting is time-invariant
// **Validates: Requirements 13.2**

import { describe, it, expect } from "vitest"
import fc from "fast-check"
import { lightingAt } from "../lighting"

describe("Feature: buildit-parity-gap-closure, Property 34: Paused cycle lighting is time-invariant", () => {
  it("returns the same preset for any now when mode is cycle and paused", () => {
    fc.assert(
      fc.property(
        fc.option(fc.integer({ min: -1e12, max: 1e12 }), { nil: undefined }),
        fc.integer({ min: -1e12, max: 1e12 }),
        fc.integer({ min: -1e12, max: 1e12 }),
        (pausedAt, now1, now2) => {
          const setting = { mode: "cycle" as const, paused: true, pausedAt }
          expect(lightingAt(setting, now1)).toBe(lightingAt(setting, now2))
        },
      ),
      { numRuns: 200 },
    )
  })
})
