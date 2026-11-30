import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { BUILDINGS } from "../config"
import { bulldozeRoadPath, computeConnected, settle } from "../engine"
import { BASE_TIME, freshCity } from "../test-utils"
import type { Building, CityState } from "../types"

// Feature: simcity-buildit-parity, Property 35: Connectivity is recomputed correctly after road removal
// **Validates: Requirements 11.11**

function piece(id: string, type: string, x: number, y: number): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: false, jobs: [], autoRun: false } as Building
}

const HALL = { x: 20, y: 20, size: 4 }
const house = BUILDINGS.find((b) => b.id === "small_house")!
const STEP = Math.ceil(house.width / 2) // road pieces (2 wide) spanned by one house

function tilesOf(x: number, y: number, w: number, h: number): string[] {
  const out: string[] = []
  for (let dx = 0; dx < w; dx++) for (let dy = 0; dy < h; dy++) out.push(`${x + dx}:${y + dy}`)
  return out
}

function touches(tiles: string[], network: Set<string>): boolean {
  return tiles.some((t) => {
    const [x, y] = t.split(":").map(Number)
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (network.has(`${x + dx}:${y + dy}`)) return true
    return false
  })
}

describe("Property 35: connectivity after road removal", () => {
  it("buildings are connected iff a road path to the City Hall remains", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 12 }),
        fc.array(fc.boolean(), { minLength: 12, maxLength: 12 }),
        (n, removeFlags) => {
          // Straight road line east of the City Hall; a house sits above every STEP-th piece.
          const roads = Array.from({ length: n }, (_, i) => piece(`r${i}`, "dirt_road", HALL.x + HALL.size + 2 * i, HALL.y))
          const houses = roads
            .filter((_, i) => i % STEP === 0)
            .map((r, k) => piece(`h${k}`, house.id, r.x, HALL.y - house.height))
          const hall = piece("hall", "city_hall", HALL.x, HALL.y)
          const city: CityState = { ...freshCity(), simoleons: 1000, buildings: [hall, ...roads, ...houses] }

          const removed = roads.filter((_, i) => removeFlags[i])
          fc.pre(removed.length > 0)
          const res = bulldozeRoadPath(city, removed.map((r) => ({ x: r.x, y: r.y })), BASE_TIME + 1000)
          expect(res.ok).toBe(true)
          if (!res.ok) return

          // Independent oracle: flood the remaining roads outward from the hall.
          const remaining = roads.filter((r) => !removed.includes(r))
          const network = new Set<string>(tilesOf(HALL.x, HALL.y, HALL.size, HALL.size))
          const reached = new Set<string>()
          for (let grew = true; grew; ) {
            grew = false
            for (const r of remaining) {
              if (reached.has(r.id)) continue
              const t = tilesOf(r.x, r.y, 2, 2)
              if (touches(t, network)) {
                reached.add(r.id)
                t.forEach((k) => network.add(k))
                grew = true
              }
            }
          }
          // The City Hall seeds the flood but its own tiles are not road:
          // buildings must touch an actual road segment.
          for (const t of tilesOf(HALL.x, HALL.y, HALL.size, HALL.size)) network.delete(t)
          const expected = new Map<string, boolean>([["hall", true]])
          remaining.forEach((r) => expected.set(r.id, reached.has(r.id)))
          houses.forEach((h) => expected.set(h.id, touches(tilesOf(h.x, h.y, house.width, house.height), network)))

          // Flags are correct immediately and stay correct after the next settle step.
          const settled = settle(res.state, BASE_TIME + 2000).state
          for (const state of [res.state, settled]) {
            expect(state.buildings.length).toBe(expected.size)
            for (const b of state.buildings) expect(b.connected, b.id).toBe(expected.get(b.id))
          }
          expect(computeConnected(res.state.buildings)).toEqual(new Set([...expected].filter(([, v]) => v).map(([id]) => id)))
        },
      ),
      { numRuns: 100 },
    )
  })
})
