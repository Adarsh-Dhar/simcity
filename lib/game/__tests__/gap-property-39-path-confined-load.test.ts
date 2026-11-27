// Feature: buildit-parity-gap-closure, Property 39: Trip load is confined to the routed path
// **Validates: Requirements 17.3**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { computeTraffic } from "../traffic"
import type { Building } from "../types"

const TAG = "Feature: buildit-parity-gap-closure, Property 39: Trip load is confined to the routed path"

function mk(id: string, type: string, x: number, y: number, over: Partial<Building> = {}): Building {
  return {
    id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null,
    buffer: 0, connected: true, jobs: [], ...over,
  }
}

// Streets are 2x2: a row spaced 2 tiles apart links only to its immediate neighbours.
// The home (cottage) touches only the first street and the shop (general_store) only the last.
const arbScenario = fc.record({
  pathLen: fc.integer({ min: 1, max: 8 }),
  offRoads: fc.integer({ min: 0, max: 4 }),
  disconnected: fc.integer({ min: 0, max: 3 }),
  population: fc.integer({ min: 1, max: 100_000 }),
  home: fc.constantFrom("cottage", "small_house"),
  shop: fc.constantFrom("general_store", "cafe"),
})

describe(TAG, () => {
  it("every path segment gets positive load and every off-path segment gets none", () => {
    fc.assert(
      fc.property(arbScenario, ({ pathLen, offRoads, disconnected, population, home, shop }) => {
        const path = Array.from({ length: pathLen }, (_, i) => mk(`p${i}`, "street", 2 * i, 0))
        const off = Array.from({ length: offRoads }, (_, i) => mk(`o${i}`, "street", 2 * i, 20))
        const dead = Array.from({ length: disconnected }, (_, i) => mk(`d${i}`, "street", 2 * i, 40, { connected: false }))
        const buildings = [
          mk("home", home, -2, 0),
          mk("shop", shop, 2 * pathLen, 0),
          ...path,
          ...off,
          ...dead,
        ]
        const { load } = computeTraffic(buildings, population)
        for (const p of path) expect(load[p.id]).toBeGreaterThan(0)
        for (const o of off) expect(load[o.id]).toBe(0)
        for (const d of dead) expect(load[d.id]).toBeUndefined()
      }),
      { numRuns: 100 },
    )
  })
})
