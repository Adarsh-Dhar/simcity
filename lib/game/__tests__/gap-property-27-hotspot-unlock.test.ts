import fc from "fast-check"
import { describe, expect, it } from "vitest"

import { SPECIALIZATIONS } from "../config"
import { isHotSpotType } from "../hotspots.catalogue"
import { specializationFor, validateSpecializationPlacement } from "../specializations"
import { freshCity } from "../test-utils"

const placeable = Object.values(SPECIALIZATIONS)
  .flatMap((s) => s.buildings)
  .filter((d) => isHotSpotType(d.id) && !d.retired)
  .map((def) => ({ spec: specializationFor(def.id)!.spec, def }))

function cityAt(population: number, def: (typeof placeable)[number]["def"]) {
  return {
    ...freshCity(),
    population,
    level: 99,
    simoleons: 1e9,
    regionalCurrency: { [def.nativeRegion!]: 1e9 },
  }
}

// Feature: buildit-parity-gap-closure, Property 27: Hot Spots unlock boundary
// **Validates: Requirements 10.2, 10.3**
describe("Feature: buildit-parity-gap-closure, Property 27: Hot Spots unlock boundary", () => {
  it("each Hot Spot unlocks at exactly its specialization's Population threshold", () => {
    for (const { spec, def } of placeable) {
      expect(validateSpecializationPlacement(cityAt(spec.unlockPopulation - 1, def), def.id)?.code).toBe("locked")
      expect(validateSpecializationPlacement(cityAt(spec.unlockPopulation, def), def.id)).toBeNull()
    }
  })

  it("is unlocked iff population >= the specialization's unlockPopulation", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...placeable),
        fc.oneof(fc.integer({ min: 0, max: 6000 }), fc.integer({ min: 490, max: 510 })),
        ({ spec, def }, population) => {
          const err = validateSpecializationPlacement(cityAt(population, def), def.id)
          if (population < spec.unlockPopulation) {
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
