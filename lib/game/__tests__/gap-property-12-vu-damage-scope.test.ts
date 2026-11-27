// Feature: buildit-parity-gap-closure, Property 12: Vu disaster damage excludes roads and the tower
// **Validates: Requirements 7.12**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "../engine"
import { withinDisaster } from "../disasters"
import { VU_TOWER } from "../tuning"
import { launchVuDisaster, type VuDisasterType } from "../vu"
import { DISASTER_BY_ID, VU_DISASTER_IDS } from "../vu.catalogue"
import type { Building, CityState, SpecialItemId } from "../types"

const T0 = 1_000_000
const TYPES = ["dirt_road", "street", "roundabout", "avenue", "highway", "cottage", "farm", "vu_tower"] as const
const DISASTERS = VU_DISASTER_IDS as VuDisasterType[]

function mk(i: number, type: string, x: number, y: number): Building {
  return { id: `b${i}`, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] }
}

const buildingsArb = fc.array(
  fc.record({ type: fc.constantFrom(...TYPES), x: fc.integer({ min: 0, max: 20 }), y: fc.integer({ min: 0, max: 20 }) }),
  { minLength: 0, maxLength: 30 },
)

function cityWith(specs: { type: string; x: number; y: number }[]): CityState {
  const base = createInitialCity("gap-p12", T0)
  const items = Object.fromEntries(Object.keys(base.specialItems).map((k) => [k, 50])) as Record<SpecialItemId, number>
  const buildings = [mk(9999, VU_TOWER.buildingId, 10, 10), ...specs.map((s, i) => mk(i, s.type, s.x, s.y))]
  return { ...base, buildings, specialItems: items, vu: { points: 0, level: VU_TOWER.maxLevel } }
}

describe("Property 12: Vu disaster damage excludes roads and the tower", () => {
  it("damages only in-radius non-road, non-tower buildings", () => {
    fc.assert(
      fc.property(
        buildingsArb,
        fc.constantFrom(...DISASTERS),
        fc.integer({ min: 0, max: 20 }),
        fc.integer({ min: 0, max: 20 }),
        (specs, disaster, tx, ty) => {
          const city = cityWith(specs)
          const result = launchVuDisaster(city, disaster, tx, ty, T0)
          expect(result.ok).toBe(true)
          if (!result.ok) return
          const radius = DISASTER_BY_ID.get(disaster)!.radius
          const roadTypes = new Set(["dirt_road", "street", "roundabout", "avenue", "highway"])
          for (const b of result.state.buildings) {
            const before = city.buildings.find((o) => o.id === b.id)!
            if (!b.damage || before.damage) continue
            expect(roadTypes.has(b.type)).toBe(false)
            expect(b.type).not.toBe(VU_TOWER.buildingId)
            expect(withinDisaster(b, { x: tx, y: ty, radius })).toBe(true)
          }
          for (const b of result.state.buildings) {
            if (roadTypes.has(b.type) || b.type === VU_TOWER.buildingId) expect(b.damage).toBeUndefined()
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})
