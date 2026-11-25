import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { ROAD_TYPES } from "../config"
import { createInitialCity, placeRoadPath, type RoadTile } from "../engine"
import type { Building, CityState } from "../types"

// Feature: simcity-buildit-parity, Property 32: Road path placement is an atomic, validated transaction
// **Validates: Requirements 11.2, 11.3, 11.4, 11.5**

const T0 = Date.UTC(2026, 0, 1)
const COST = ROAD_TYPES.dirt.cost

function building(type: string, x: number, y: number): Building {
  return { id: `${type}-${x}-${y}`, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: false, jobs: [] }
}

function baseCity(simoleons: number, buildings: Building[] = []): CityState {
  return { ...createInitialCity("p32", T0), simoleons, buildings }
}

/** Straight 2x2-piece path; every coordinate is even. */
function pathOf(horizontal: boolean, x0: number, y0: number, len: number): RoadTile[] {
  return Array.from({ length: len }, (_, i) => (horizontal ? { x: x0 + 2 * i, y: y0 } : { x: x0, y: y0 + 2 * i }))
}

// Starting plots cover cells 8..31; x/y 8..22 even with length <= 8 stays inside.
const unlockedPath = fc
  .record({ horizontal: fc.boolean(), cx: fc.integer({ min: 4, max: 15 }), cy: fc.integer({ min: 4, max: 15 }), len: fc.integer({ min: 1, max: 8 }) })
  .map((p) => {
    // Clamp so the last piece (covering x..x+1) stays within cells 8..31.
    const start = p.horizontal ? p.cx * 2 : p.cy * 2
    const len = Math.min(p.len, Math.floor((30 - start) / 2) + 1)
    return pathOf(p.horizontal, p.cx * 2, p.cy * 2, len)
  })

// Path whose first piece sits on a locked plot (x in 2..6) but is in bounds, running east into unlocked land.
const lockedPath = fc
  .record({ lx: fc.constantFrom(2, 4, 6), cy: fc.integer({ min: 4, max: 11 }), len: fc.integer({ min: 1, max: 6 }) })
  .map((p) => pathOf(true, p.lx, p.cy * 2, p.len))

const opts = { numRuns: 100 }

describe("Property 32: Road path placement is an atomic, validated transaction", () => {
  it("places all missing segments, charges the total once, and writes one ledger entry", () => {
    fc.assert(
      fc.property(unlockedPath, fc.integer({ min: 0, max: 50 }), fc.integer({ min: 0, max: 8 }), (tiles, extra, preRoads) => {
        const existing = tiles.slice(0, Math.min(preRoads, tiles.length)).map((t) => building("dirt_road", t.x, t.y))
        const fresh = tiles.length - existing.length
        const total = fresh * COST
        const city = baseCity(total + extra, existing)
        const res = placeRoadPath(city, tiles, T0)
        expect(res.ok).toBe(true)
        if (!res.ok) return
        expect(res.state.simoleons).toBe(city.simoleons - total)
        expect(res.state.buildings.length).toBe(city.buildings.length + fresh)
        for (const t of tiles) expect(res.state.buildings.some((b) => b.x === t.x && b.y === t.y && b.type === "dirt_road")).toBe(true)
        const entries = res.state.ledger.slice(city.ledger.length)
        if (total > 0) {
          expect(entries.length).toBe(1)
          expect(entries[0].resource).toBe("simoleons")
          expect(entries[0].delta).toBe(-total)
        } else {
          expect(entries.length).toBe(0)
        }
      }),
      opts,
    )
  })

  it("rejects with `occupied` when a tile holds a non-road building, leaving the city unchanged", () => {
    fc.assert(
      fc.property(unlockedPath, fc.nat(), (tiles, pick) => {
        const blocker = tiles[pick % tiles.length]
        const city = baseCity(100000, [building("farm", blocker.x, blocker.y)])
        const res = placeRoadPath(city, tiles, T0)
        expect(res.ok).toBe(false)
        if (res.ok) return
        expect(res.error.code).toBe("occupied")
        expect(city.buildings.length).toBe(1)
        expect(city.simoleons).toBe(100000)
        expect(city.ledger.length).toBe(0)
      }),
      opts,
    )
  })

  it("rejects with `locked` when a tile lies on a locked plot", () => {
    fc.assert(
      fc.property(lockedPath, (tiles) => {
        const city = baseCity(100000)
        const res = placeRoadPath(city, tiles, T0)
        expect(res.ok).toBe(false)
        if (res.ok) return
        expect(res.error.code).toBe("locked")
        expect(city.buildings.length).toBe(0)
        expect(city.simoleons).toBe(100000)
        expect(city.ledger.length).toBe(0)
      }),
      opts,
    )
  })

  it("rejects with `unaffordable` when the balance is below the total cost", () => {
    fc.assert(
      fc.property(unlockedPath, fc.integer({ min: 1, max: 100 }), (tiles, shortBy) => {
        const total = tiles.length * COST
        const balance = Math.max(0, total - shortBy)
        const city = baseCity(balance)
        const res = placeRoadPath(city, tiles, T0)
        expect(res.ok).toBe(false)
        if (res.ok) return
        expect(res.error.code).toBe("unaffordable")
        expect(city.buildings.length).toBe(0)
        expect(city.simoleons).toBe(balance)
        expect(city.ledger.length).toBe(0)
      }),
      opts,
    )
  })
})
