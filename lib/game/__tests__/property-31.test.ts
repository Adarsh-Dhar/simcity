import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { ROAD_TYPE_ORDER } from "../config"
import { createInitialCity, planRoadPath } from "../engine"

// Feature: simcity-buildit-parity, Property 31: Road path planning produces a single connected, non-repeating sequence
// **Validates: Requirements 11.16**

const snap = (n: number) => n - (((n % 2) + 2) % 2)

describe("Property 31: road path planning", () => {
  it("produces a connected, non-repeating sequence from start to end", () => {
    const city = createInitialCity("p31", 0)
    const coord = fc.integer({ min: -40, max: 80 })
    fc.assert(
      fc.property(coord, coord, coord, coord, fc.constantFrom(...ROAD_TYPE_ORDER), (sx, sy, ex, ey, roadType) => {
        const plan = planRoadPath(city, { x: sx, y: sy }, { x: ex, y: ey }, roadType)
        const { tiles } = plan
        expect(tiles.length).toBeGreaterThan(0)
        expect(plan.blocked).toHaveLength(tiles.length)
        expect(tiles[0]).toEqual({ x: snap(sx), y: snap(sy) })
        expect(tiles[tiles.length - 1]).toEqual({ x: snap(ex), y: snap(ey) })
        const seen = new Set<string>()
        tiles.forEach((t, i) => {
          const k = `${t.x},${t.y}`
          expect(seen.has(k)).toBe(false)
          seen.add(k)
          if (i > 0) {
            const p = tiles[i - 1]
            // 2x2 pieces share an edge when their origins are exactly 2 apart on one axis.
            expect(Math.abs(p.x - t.x) + Math.abs(p.y - t.y)).toBe(2)
          }
        })
      }),
      { numRuns: 200 },
    )
  })
})
