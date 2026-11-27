import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { createInitialCity } from "./engine"
import { VU_TOWER } from "./tuning"
import { affectedBuildings, launchVuDisaster } from "./vu"
import { DISASTER_CATALOGUE } from "./vu.catalogue"
import type { Building, CityState, SpecialItemId } from "./types"

const NOW = 50_000_000
const mk = (id: string, type: string, x: number, y: number): Building => ({
  id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [],
})
const dist = (b: { x: number; y: number }, x: number, y: number) => Math.hypot(b.x - x, b.y - y)

// Feature: buildit-mechanics-parity-rebuild, Property 13: Affected buildings never exceed the disaster radius
describe("Property 13: Affected buildings never exceed the disaster radius", () => {
  it("affectedBuildings contains exactly the buildings within the radius", () => {
    /** **Validates: Requirements 9.2, 9.14** */
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 12 }),
        fc.integer({ min: 0, max: 39 }),
        fc.integer({ min: 0, max: 39 }),
        fc.array(fc.tuple(fc.integer({ min: 0, max: 39 }), fc.integer({ min: 0, max: 39 })), { maxLength: 30 }),
        (radius, x, y, pts) => {
          const buildings = pts.map(([bx, by], i) => mk(`h${i}`, "house", bx, by))
          const hit = new Set(affectedBuildings(buildings, { x, y }, radius).map((b) => b.id))
          for (const b of buildings) {
            if (dist(b, x, y) <= radius) expect(hit.has(b.id)).toBe(true)
            else expect(hit.has(b.id)).toBe(false)
          }
        },
      ),
      { numRuns: 100 },
    )
  })

  it("a launched disaster damages only buildings within the radius", () => {
    /** **Validates: Requirements 9.2, 9.14** */
    fc.assert(
      fc.property(
        fc.constantFrom(...DISASTER_CATALOGUE),
        fc.integer({ min: 0, max: 39 }),
        fc.integer({ min: 0, max: 39 }),
        fc.array(fc.tuple(fc.integer({ min: 0, max: 39 }), fc.integer({ min: 0, max: 39 })), { maxLength: 30 }),
        (spec, x, y, pts) => {
          const base = createInitialCity("vu-p13", NOW)
          const specialItems: Partial<Record<SpecialItemId, number>> = {}
          for (const [id, qty] of Object.entries(spec.requiredItems) as [SpecialItemId, number][]) specialItems[id] = qty
          const city: CityState = {
            ...base,
            buildings: [mk("vu", VU_TOWER.buildingId, 39, 39), ...pts.map(([bx, by], i) => mk(`h${i}`, "house", bx, by))],
            specialItems: specialItems as CityState["specialItems"],
            vu: { points: 0, level: 18 },
          }
          const result = launchVuDisaster(city, spec.id, x, y, NOW)
          expect(result.ok).toBe(true)
          if (!result.ok) return
          for (const b of result.state.buildings) {
            if (b.type === VU_TOWER.buildingId) continue
            if (dist(b, x, y) <= spec.radius) expect(b.damage).toBeDefined()
            else expect(b.damage).toBeUndefined()
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})
