// Feature: buildit-parity-gap-closure, Property 10: Vu Tower placement is population-and-uniqueness gated
// **Validates: Requirements 7.4, 7.5**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity, placeBuilding, validatePlacement } from "../engine"
import { VU_TOWER } from "../tuning"
import type { Building, CityState } from "../types"

const TAG = "Feature: buildit-parity-gap-closure, Property 10: Vu Tower placement is population-and-uniqueness gated"

/** Founds a city (City Hall plus a connecting road) so a Vu Tower can touch the road network. */
function foundedCity(): CityState {
  let city: CityState = { ...createInitialCity("gap-p10", 1_000_000), buildings: [], simoleons: 10_000_000, level: 60 }
  const hall = placeBuilding(city, { type: "city_hall", x: 20, y: 20 }, 1_000)
  if (!hall.ok) throw new Error(`city hall placement failed: ${JSON.stringify(hall)}`)
  city = hall.state
  const hallBuilding = city.buildings.find((b) => b.type === "city_hall")!
  for (let y = hallBuilding.y - 4; y < hallBuilding.y + 8; y += 2) {
    for (let x = hallBuilding.x - 4; x < hallBuilding.x + 8; x += 2) {
      const road = placeBuilding(city, { type: "street", x, y }, 1_000)
      if (road.ok) {
        city = road.state
        if (city.buildings.some((b) => b.type === "street" && b.connected)) return city
      }
    }
  }
  throw new Error("road placement failed")
}

const BASE = foundedCity()

function richCity(population: number): CityState {
  return { ...BASE, population }
}

/** Finds a tile where a Vu Tower is otherwise placeable (population gate satisfied). */
function findSpot(): { x: number; y: number } {
  const city = richCity(VU_TOWER.unlockPopulation)
  for (let y = 0; y < 80; y++) {
    for (let x = 0; x < 80; x++) {
      if (validatePlacement(city, { type: VU_TOWER.buildingId, x, y }) === null) return { x, y }
    }
  }
  throw new Error("no valid Vu Tower spot found in fixture city")
}

const spot = findSpot()

describe(TAG, () => {
  it("fixture has a valid spot at the unlock population", () => {
    expect(validatePlacement(richCity(VU_TOWER.unlockPopulation), { type: VU_TOWER.buildingId, ...spot })).toBeNull()
  })

  it("rejects below the unlock population and leaves the city unchanged (Req 7.4)", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: VU_TOWER.unlockPopulation - 1 }), (pop) => {
        const city = richCity(pop)
        const err = validatePlacement(city, { type: VU_TOWER.buildingId, ...spot })
        expect(err?.code).toBe("locked")
        const result = placeBuilding(city, { type: VU_TOWER.buildingId, ...spot }, 1_000)
        expect(result.ok).toBe(false)
        expect(city.buildings.some((b) => b.type === VU_TOWER.buildingId)).toBe(false)
      }),
      { numRuns: 100 },
    )
  })

  it("accepts at or above the unlock population when none exists (Req 7.4)", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1_000_000 }), (extra) => {
        const city = richCity(VU_TOWER.unlockPopulation + extra)
        expect(validatePlacement(city, { type: VU_TOWER.buildingId, ...spot })).toBeNull()
        const result = placeBuilding(city, { type: VU_TOWER.buildingId, ...spot }, 1_000)
        expect(result.ok).toBe(true)
        if (result.ok) {
          expect(result.state.buildings.filter((b) => b.type === VU_TOWER.buildingId)).toHaveLength(1)
        }
      }),
      { numRuns: 100 },
    )
  })

  it("rejects a second tower regardless of population or status (Req 7.5)", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.constantFrom<Building["status"]>("active", "under_construction"),
        (extra, status) => {
          const first = placeBuilding(richCity(VU_TOWER.unlockPopulation + extra), { type: VU_TOWER.buildingId, ...spot }, 1_000)
          expect(first.ok).toBe(true)
          if (!first.ok) return
          const existing = first.state.buildings.map((b) => (b.type === VU_TOWER.buildingId ? { ...b, status } : b))
          const city = { ...first.state, buildings: existing, population: VU_TOWER.unlockPopulation + extra }
          const err = validatePlacement(city, { type: VU_TOWER.buildingId, x: spot.x + 40, y: spot.y })
          expect(err?.code).toBe("occupied")
          const second = placeBuilding(city, { type: VU_TOWER.buildingId, x: spot.x + 40, y: spot.y }, 2_000)
          expect(second.ok).toBe(false)
          expect(city.buildings.filter((b) => b.type === VU_TOWER.buildingId)).toHaveLength(1)
        },
      ),
      { numRuns: 100 },
    )
  })
})
