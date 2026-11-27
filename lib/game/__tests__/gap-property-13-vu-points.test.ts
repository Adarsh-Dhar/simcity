// Feature: buildit-parity-gap-closure, Property 13: Vu points formula
// **Validates: Requirements 7.13**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "../engine"
import { VU_TOWER } from "../tuning"
import { launchVuDisaster, type VuDisasterType } from "../vu"
import type { Building, CityState, SpecialItemId } from "../types"

const TYPES = Object.keys(VU_TOWER.disasters) as VuDisasterType[]

function building(id: string, type: string, x: number, y: number, damaged: boolean): Building {
  return {
    id,
    type,
    x,
    y,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: true,
    jobs: [],
    ...(damaged ? { damage: { disasterId: "earlier", repairCost: 1 } } : {}),
  } as Building
}

describe("Property 13: Vu points formula", () => {
  it("points gained = basePoints + pointsPerBuilding * newly damaged buildings", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...TYPES),
        fc.integer({ min: 0, max: 5_000 }),
        // each house: offset from target (some inside, some outside radius) and pre-damaged flag
        fc.array(
          fc.record({ dx: fc.integer({ min: -10, max: 10 }), dy: fc.integer({ min: -10, max: 10 }), damaged: fc.boolean() }),
          { maxLength: 15 },
        ),
        (type, startPoints, houses) => {
          const spec = VU_TOWER.disasters[type]
          const tx = 50
          const ty = 50
          const base = createInitialCity("gap-p13", 1_000_000)
          const specialItems = { ...base.specialItems } as Record<SpecialItemId, number>
          for (const [id, qty] of Object.entries(spec.items)) specialItems[id as SpecialItemId] = qty
          const city: CityState = {
            ...base,
            specialItems,
            vu: { points: startPoints, level: 5 },
            buildings: [
              building("tower", VU_TOWER.buildingId, 100, 100, false),
              ...houses.map((h, i) => building(`h${i}`, "cottage", tx + h.dx, ty + h.dy, h.damaged)),
            ],
          }
          // Houses at distinct positions are not required; count by position per building.
          const expected = houses.filter(
            (h) => !h.damaged && h.dx * h.dx + h.dy * h.dy <= spec.radius * spec.radius,
          ).length

          const result = launchVuDisaster(city, type, tx, ty, 10_000_000)
          expect(result.ok).toBe(true)
          if (!result.ok) return
          expect(result.state.vu!.points - startPoints).toBe(spec.basePoints + spec.pointsPerBuilding * expected)
        },
      ),
      { numRuns: 100 },
    )
  })
})
