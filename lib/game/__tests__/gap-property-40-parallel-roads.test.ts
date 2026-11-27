// Feature: buildit-parity-gap-closure, Property 40: Adding a parallel path lowers peak load on the original path
// **Validates: Requirements 17.4**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { ROAD_TYPES, ROAD_TYPE_ORDER } from "../config"
import { computeTraffic } from "../traffic"
import type { Building } from "../types"

const ROAD_IDS = ROAD_TYPE_ORDER.map((t) => ROAD_TYPES[t].buildingId)

const piece = (id: string, type: string, x: number, y: number): Building =>
  ({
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
  }) as unknown as Building

// Home (left) and shop (right) joined by a straight row of 2x2 road segments "a<i>" at y=0.
// The home and shop sit at y=1 so they also touch the optional parallel row "b<i>" at y=2.
function layout(n: number, types: string[], parallelTypes: string[] | null): Building[] {
  const out: Building[] = [piece("home", "cottage", 0, 1), piece("shop", "general_store", 2 + 2 * n, 1)]
  for (let i = 0; i < n; i++) out.push(piece(`a${i}`, types[i], 2 + 2 * i, 0))
  if (parallelTypes) for (let i = 0; i < n; i++) out.push(piece(`b${i}`, parallelTypes[i], 2 + 2 * i, 2))
  return out
}

const maxOver = (load: Record<string, number>, n: number) =>
  Math.max(...Array.from({ length: n }, (_, i) => load[`a${i}`] ?? 0))

describe("Feature: buildit-parity-gap-closure, Property 40: Adding a parallel path lowers peak load on the original path", () => {
  it("never raises, and strictly lowers, the original path's maximum Trip_Load", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 3, max: 8 }),
        fc.array(fc.constantFrom(...ROAD_IDS), { minLength: 8, maxLength: 8 }),
        fc.array(fc.constantFrom(...ROAD_IDS), { minLength: 8, maxLength: 8 }),
        fc.integer({ min: 1, max: 100_000 }),
        (n, aTypes, bTypes, population) => {
          const before = maxOver(computeTraffic(layout(n, aTypes, null), population).load, n)
          const after = maxOver(computeTraffic(layout(n, aTypes, bTypes), population).load, n)
          expect(before).toBeGreaterThan(0)
          expect(after).toBeLessThanOrEqual(before)
          expect(after).toBeLessThan(before)
        },
      ),
      { numRuns: 200 },
    )
  })
})
