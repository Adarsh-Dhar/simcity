// Feature: buildit-parity-gap-closure, Property 35: Fixed-mode lighting matches its preset
// **Validates: Requirements 13.3**

import { describe, it, expect } from "vitest"
import fc from "fast-check"
import { LIGHTING_PRESETS, lightingAt, type LightingPresetId } from "../lighting"

const fixedMode = fc.constantFrom<LightingPresetId>("sunrise", "noon", "sunset", "midnight")

describe("Feature: buildit-parity-gap-closure, Property 35: Fixed-mode lighting matches its preset", () => {
  it("returns LIGHTING_PRESETS[mode] for any now, paused, pausedAt", () => {
    fc.assert(
      fc.property(
        fixedMode,
        fc.boolean(),
        fc.option(fc.integer({ min: -1e12, max: 1e12 }), { nil: undefined }),
        fc.integer({ min: -1e12, max: 1e12 }),
        (mode, paused, pausedAt, now) => {
          const result = lightingAt({ mode, paused, pausedAt }, now)
          expect(result).toBe(LIGHTING_PRESETS[mode])
          expect(result).toEqual(LIGHTING_PRESETS[mode])
        },
      ),
      { numRuns: 100 },
    )
  })
})
