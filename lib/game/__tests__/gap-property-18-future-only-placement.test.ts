// Feature: buildit-parity-gap-closure, Property 18: Future-only buildings are confined to the Future District
// **Validates: Requirements 8.5**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { BUILDINGS } from "../config"
import { createInitialCity, validatePlacement } from "../engine"
import type { CityState } from "../types"

const TAG = "Feature: buildit-parity-gap-closure, Property 18: Future-only buildings are confined to the Future District"

const FUTURE_ONLY = BUILDINGS.filter((b) => b.futureOnly)
const OTHER_THEMES = ["farmland", "mountain", "coastal", "desert", "arctic", "tropical", "volcanic", "capital", ""]

function cityWithTheme(theme: string | undefined, level: number): CityState {
  const base = { ...createInitialCity("gap-p18", 1_000_000), simoleons: 100_000_000, level }
  return { ...base, satelliteTheme: theme as CityState["satelliteTheme"] }
}

const arbDef = fc.constantFrom(...FUTURE_ONLY)
const arbPos = fc.record({ x: fc.integer({ min: -5, max: 90 }), y: fc.integer({ min: -5, max: 90 }) })

describe(TAG, () => {
  it("fixture has future-only definitions", () => {
    expect(FUTURE_ONLY.length).toBeGreaterThan(0)
  })

  it("rejects every future-only building outside a Future District (Req 8.5)", () => {
    fc.assert(
      fc.property(
        arbDef,
        fc.constantFrom<string | undefined>(undefined, ...OTHER_THEMES),
        fc.integer({ min: 1, max: 100 }),
        arbPos,
        (def, theme, level, pos) => {
          const city = cityWithTheme(theme, level)
          const result = validatePlacement(city, { type: def.id, ...pos })
          expect(result).not.toBeNull()
          expect(result?.code).toBe("locked")
          expect(result?.message).toContain("Future District")
        },
      ),
      { numRuns: 100 },
    )
  })

  it("never raises the future-only rejection inside a Future District", () => {
    fc.assert(
      fc.property(arbDef, fc.integer({ min: 1, max: 100 }), arbPos, (def, level, pos) => {
        const city = cityWithTheme("future", level)
        const result = validatePlacement(city, { type: def.id, ...pos })
        expect(result?.message ?? "").not.toContain("can only be built in a Future District")
      }),
      { numRuns: 100 },
    )
  })
})
