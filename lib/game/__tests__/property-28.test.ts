import fc from "fast-check"
import { describe, it, expect } from "vitest"
import { residentialMaxPopulation } from "../residential.catalogue"
import { settle } from "../engine"
import { BASE_TIME, freshCity } from "../test-utils"
import type { Building, CityState } from "../types"

// Feature: simcity-buildit-parity, Property 28: Population excludes abandoned Residents
// **Validates: Requirements 9.7**
describe("Property 28: Population excludes abandoned Residents", () => {
  it("population equals the sum of residents of non-abandoned zones", () => {
    const arbZone = fc.record({
      abandoned: fc.boolean(),
      residents: fc.integer({ min: 0, max: residentialMaxPopulation("residential_zone") }),
    })
    fc.assert(
      fc.property(fc.array(arbZone, { minLength: 1, maxLength: 5 }), fc.integer({ min: 0, max: 3600 * 1000 }), (zones, dt) => {
        const base = freshCity("p28", BASE_TIME)
        const hall: Building = { id: "p28-hall", type: "city_hall", x: 8, y: 8, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] }
        const built: Building[] = zones.map((z, i) => ({
          id: `p28-zone-${i}`,
          type: "residential_zone",
          x: 12 + (i % 3) * 3,
          y: 12 + Math.floor(i / 3) * 3,
          rotation: 0,
          level: 1,
          status: "active",
          endsAt: null,
          buffer: 0,
          connected: true,
          jobs: [],
          tier: "residential_zone",
          residents: z.residents,
          ...(z.abandoned ? { abandoned: true } : {}),
        }))
        const city: CityState = { ...base, buildings: [...base.buildings, hall, ...built] }
        const { state } = settle(city, BASE_TIME + dt)
        const expected = state.buildings
          .filter((b) => b.id.startsWith("p28-zone-") && !b.abandoned)
          .reduce((s, b) => s + (b.residents ?? 0), 0)
        const others = state.buildings.filter((b) => !b.id.startsWith("p28-zone-") && b.residents !== undefined)
        fc.pre(others.length === 0)
        expect(state.population).toBe(expected)
      }),
      { numRuns: 100 },
    )
  })
})
