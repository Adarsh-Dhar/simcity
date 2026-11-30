// Feature: simcity-buildit-parity, Property 19: Specialization building placement gating
// **Validates: Requirements 7.3, 7.4, 7.5**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { SPECIALIZATIONS } from "../config"
import { placeBuilding } from "../engine"
import { validateSpecializationPlacement } from "../specializations"
import { BASE_TIME, arbPlaceRequest, freshCity } from "../test-utils"
import type { CityState } from "../types"

const ALL = Object.values(SPECIALIZATIONS).flatMap((spec) => spec.buildings.filter((d) => !d.retired).map((def) => ({ spec, def })))
const arbEntry = fc.constantFrom(...ALL)
const arbPos = arbPlaceRequest.map((r) => ({ x: r.x, y: r.y, rotation: r.rotation }))

function withState(population: number, level: number, simoleons: number): CityState {
  return {
    ...freshCity("p19", BASE_TIME),
    population,
    level,
    simoleons,
    regionalCurrency: { green_valley: 1e9, limestone_cliffs: 1e9, frosty_fjords: 1e9, sunny_isles: 1e9, cactus_canyon: 1e9 },
  }
}

function expectRejected(city: CityState, type: string, pos: { x: number; y: number; rotation?: 0 | 1 | 2 | 3 }, code: string) {
  const before = structuredClone(city)
  const direct = validateSpecializationPlacement(city, type)
  expect(direct?.code).toBe(code)
  const result = placeBuilding(city, { type, ...pos }, BASE_TIME + 1000)
  expect(result.ok).toBe(false)
  if (!result.ok) expect(result.error.code).toBe(code)
  expect(city).toEqual(before)
}

describe("Property 19: Specialization building placement gating", () => {
  it("rejects with `locked` when Population is below the Specialization threshold", () => {
    fc.assert(
      fc.property(
        arbEntry.filter(({ spec }) => spec.unlockPopulation >= 1),
        fc.double({ min: 0, max: 1, noNaN: true, maxExcluded: true }),
        fc.integer({ min: 1, max: 60 }),
        fc.integer({ min: 0, max: 1_000_000 }),
        arbPos,
        ({ spec, def }, frac, level, simoleons, pos) => {
          const population = Math.floor(frac * spec.unlockPopulation)
          expectRejected(withState(population, level, simoleons), def.id, pos, "locked")
        },
      ),
      { numRuns: 100 },
    )
  })

  it("rejects with `locked` when City level is below the building's unlock level", () => {
    fc.assert(
      fc.property(
        arbEntry.filter(({ def }) => def.unlockLevel >= 2),
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.nat(1000),
        fc.nat(1000),
        arbPos,
        ({ spec, def }, simoleons, popExtra, lvlPick, pos) => {
          const level = 1 + (lvlPick % (def.unlockLevel - 1))
          expectRejected(withState(spec.unlockPopulation + popExtra, level, simoleons), def.id, pos, "locked")
        },
      ),
      { numRuns: 100 },
    )
  })

  it("rejects with `unaffordable` when Simoleons are below the cost", () => {
    fc.assert(
      fc.property(
        arbEntry,
        fc.nat(1000),
        fc.nat(60),
        fc.nat(1_000_000),
        arbPos,
        ({ spec, def }, popExtra, lvlExtra, shortPick, pos) => {
          // Hot_Spots are gated by native-region Regional_Currency, not Simoleons.
          fc.pre(def.hotSpot !== true)
          const simoleons = shortPick % def.cost
          expectRejected(withState(spec.unlockPopulation + popExtra, def.unlockLevel + lvlExtra, simoleons), def.id, pos, "unaffordable")
        },
      ),
      { numRuns: 100 },
    )
  })

  it("accepts the gate when Population, level and Simoleons all suffice", () => {
    fc.assert(
      fc.property(arbEntry, fc.nat(1000), fc.nat(60), fc.nat(100000), ({ spec, def }, popExtra, lvlExtra, cashExtra) => {
        const city = withState(spec.unlockPopulation + popExtra, def.unlockLevel + lvlExtra, def.cost + cashExtra)
        expect(validateSpecializationPlacement(city, def.id)).toBeNull()
      }),
      { numRuns: 100 },
    )
  })
})
