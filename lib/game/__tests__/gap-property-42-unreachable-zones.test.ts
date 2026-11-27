// Feature: buildit-parity-gap-closure, Property 42: Unreachable zones carry no load
// **Validates: Requirements 17.6**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { BUILDINGS } from "../config"
import { computeTraffic } from "../traffic"
import type { Building } from "../types"

const TAG = "Feature: buildit-parity-gap-closure, Property 42: Unreachable zones carry no load"
const SHOP = BUILDINGS.find((b) => b.category === "commercial")!.id

function mk(id: string, type: string, x: number, y: number): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] }
}

/** A straight run of 2x2 streets starting at (x0, y), with the given id prefix. */
const strip = (prefix: string, x0: number, y: number, n: number) =>
  Array.from({ length: n }, (_, i) => mk(`${prefix}${i}`, "street", x0 + i * 2, y))

describe(TAG, () => {
  it("homes on a road island with no destination add no load, while a connected island still loads", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 6 }), // isolated road length
        fc.integer({ min: 1, max: 4 }), // isolated homes
        fc.integer({ min: 2, max: 6 }), // connected road length
        fc.integer({ min: 1, max: 20000 }), // population
        (isoLen, isoHomes, liveLen, population) => {
          const isoRoads = strip("a", 0, 0, isoLen)
          const homes = Array.from({ length: isoHomes }, (_, i) => mk(`ah${i}`, "cottage", i * 2, 2))
          // Far away: its own road strip with one home and one shop.
          const liveRoads = strip("b", 100, 0, liveLen)
          const live = [mk("bh", "cottage", 100, 2), mk("bs", SHOP, 100 + (liveLen - 1) * 2, 2)]
          const t = computeTraffic([...isoRoads, ...homes, ...liveRoads, ...live], population)

          for (const r of isoRoads) {
            expect(t.load[r.id]).toBe(0)
            expect(t.congested[r.id]).toBe(false)
          }
          expect(liveRoads.reduce((s, r) => s + t.load[r.id], 0)).toBeGreaterThan(0)
        },
      ),
      { numRuns: 100 },
    )
  })

  it("with no destination anywhere, every road carries zero load", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 6 }), fc.integer({ min: 1, max: 4 }), fc.integer({ min: 0, max: 20000 }), (len, n, pop) => {
        const roads = strip("r", 0, 0, len)
        const homes = Array.from({ length: n }, (_, i) => mk(`h${i}`, "cottage", i * 2, 2))
        const t = computeTraffic([...roads, ...homes], pop)
        for (const r of roads) expect(t.load[r.id]).toBe(0)
      }),
      { numRuns: 100 },
    )
  })
})
