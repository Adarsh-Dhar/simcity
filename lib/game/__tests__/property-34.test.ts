import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { BUILDINGS, BULLDOZE_REFUND_FRACTION, ROAD_TYPES, ROAD_TYPE_ORDER } from "../config"
import { bulldozeBuilding, bulldozeRoadPath } from "../engine"
import { BASE_TIME, freshCity } from "../test-utils"
import type { Building, CityState } from "../types"

// Feature: simcity-buildit-parity, Property 34: Bulldoze refunds are an exact fraction of cost, floored
// **Validates: Requirements 11.10, 11.14**

function piece(id: string, type: string, x: number, y: number): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: false, jobs: [], autoRun: false } as Building
}

const refundable = BUILDINGS.filter((b) => b.category !== "road" && !b.fixed && b.id !== "city_hall")

describe("Property 34: bulldoze refunds", () => {
  it("each removed road segment refunds floor(cost * bulldozeRefundFraction)", () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...ROAD_TYPE_ORDER), { minLength: 1, maxLength: 12 }),
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.infiniteStream(fc.boolean()),
        (types, balance, picks) => {
          const roads = types.map((t, i) => piece(`r${i}`, ROAD_TYPES[t].buildingId, 20 + 2 * i, 20))
          const city: CityState = { ...freshCity(), simoleons: balance, buildings: roads }
          const it = picks[Symbol.iterator]()
          const chosen = roads.map((_, i) => i).filter((i) => i === 0 || it.next().value)
          const tiles = chosen.map((i) => ({ x: roads[i].x, y: roads[i].y }))

          const expected = chosen.reduce((s, i) => {
            const def = ROAD_TYPES[types[i]]
            return s + Math.floor(def.cost * def.bulldozeRefundFraction)
          }, 0)

          const res = bulldozeRoadPath(city, tiles, BASE_TIME + 1000)
          expect(res.ok).toBe(true)
          if (!res.ok) return
          expect(res.state.simoleons).toBe(balance + expected)
          expect(res.state.buildings.length).toBe(roads.length - chosen.length)
        },
      ),
      { numRuns: 100 },
    )
  })

  it("a confirmed non-road bulldoze refunds floor(cost * refund fraction)", () => {
    fc.assert(
      fc.property(fc.constantFrom(...refundable), fc.integer({ min: 0, max: 1_000_000 }), (def, balance) => {
        const city: CityState = { ...freshCity(), simoleons: balance, buildings: [piece("b1", def.id, 40, 40)] }
        const res = bulldozeBuilding(city, "b1", BASE_TIME + 1000)
        expect(res.ok).toBe(true)
        if (!res.ok) return
        expect(res.state.simoleons).toBe(balance + Math.floor((def.cost.coins ?? 0) * BULLDOZE_REFUND_FRACTION))
        expect(res.state.buildings.some((b) => b.id === "b1")).toBe(false)
      }),
      { numRuns: 100 },
    )
  })
})
