// Feature: buildit-parity-gap-closure, Property 2: Retired region is unreachable but resolvable
// **Validates: Requirements 4.10, 4.11**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { settle } from "../engine"
import { checkSatelliteCreation, createSatelliteCity } from "../satellite"
import { BASE_TIME } from "../test-utils"
import { themedRegionById } from "../themes"

describe("Feature: buildit-parity-gap-closure, Property 2: Retired region is unreachable but resolvable", () => {
  it("rejects founding the tech region with unknown_theme for any level, population and owned set", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 200 }),
        fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }),
        fc.subarray(["forest", "desert", "industrial", "tundra", "island", "tech"]),
        (capitalLevel, totalPopulation, existingThemes) => {
          expect(checkSatelliteCreation({ capitalLevel, totalPopulation, existingThemes, themeId: "tech" })).toEqual({
            ok: false,
            error: "unknown_theme",
          })
        },
      ),
      { numRuns: 100 },
    )
  })

  it("still resolves tech and round-trips/settles an existing tech satellite", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 60 }),
        fc.integer({ min: 0, max: 7 * 24 * 3_600_000 }),
        (level, elapsed) => {
          expect(themedRegionById("tech")?.retired).toBe(true)
          const sat = createSatelliteCity("sat-tech", "acct", "tech", level, BASE_TIME)
          expect(sat.satelliteTheme).toBe("tech")
          const reloaded = JSON.parse(JSON.stringify(sat))
          expect(reloaded).toEqual(sat)
          const { state } = settle(reloaded, BASE_TIME + elapsed)
          expect(state.satelliteTheme).toBe("tech")
          expect(themedRegionById(state.satelliteTheme)?.id).toBe("tech")
          expect(JSON.parse(JSON.stringify(state))).toEqual(state)
        },
      ),
      { numRuns: 100 },
    )
  })
})
