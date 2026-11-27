import fc from "fast-check"
import { describe, expect, it } from "vitest"

import { SPECIALIZATIONS } from "../config"
import { validateSpecializationPlacement } from "../specializations"
import { freshCity } from "../test-utils"

const HOT_SPOTS = SPECIALIZATIONS.hot_spots
const placeable = HOT_SPOTS.buildings.filter((d) => !d.retired)

function cityAt(population: number, def: (typeof placeable)[number]) {
  return { ...freshCity(), population, level: 99, simoleons: 1e9 + def.cost }
}

// Feature: buildit-parity-gap-closure, Property 27: Hot Spots unlock boundary
// **Validates: Requirements 10.2, 10.3**
describe("Feature: buildit-parity-gap-closure, Property 27: Hot Spots unlock boundary", () => {
  it("unlocks at exactly 1000 population (999 locked, 1000 unlocked)", () => {
    expect(HOT_SPOTS.unlockPopulation).toBe(1000)
    for (const def of placeable) {
      expect(validateSpecializationPlacement(cityAt(999, def), def.id)?.code).toBe("locked")
      expect(validateSpecializationPlacement(cityAt(1000, def), def.id)).toBeNull()
    }
  })

  it("is unlocked iff population >= HOT_SPOTS.unlockPopulation", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...placeable),
        fc.oneof(fc.integer({ min: 0, max: 5000 }), fc.integer({ min: 990, max: 1010 })),
        (def, population) => {
          const err = validateSpecializationPlacement(cityAt(population, def), def.id)
          if (population < HOT_SPOTS.unlockPopulation) {
            expect(err?.code).toBe("locked")
          } else {
            expect(err).toBeNull()
          }
        },
      ),
      { numRuns: 200 },
    )
  })
})
