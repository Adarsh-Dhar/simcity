// Feature: simcity-buildit-parity, Property 29: Traffic load is non-negative and congestion is a pure function of load and capacity
// **Validates: Requirements 10.1, 10.3, 10.4, 10.10**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { BUILDINGS, ROAD_TYPES, ROAD_TYPE_ORDER, TRAFFIC } from "../config"
import { computeTraffic, isCongested, roadCapacity } from "../traffic"
import type { Building } from "../types"

const COMMERCIAL = BUILDINGS.find((b) => b.category === "commercial")!.id

function mk(id: string, type: string, over: Partial<Building> = {}): Building {
  return {
    id, type, x: 0, y: 0, rotation: 0, level: 1, status: "active", endsAt: null,
    buffer: 0, connected: true, jobs: [], ...over,
  }
}

const arbRoad = fc.constantFrom(...ROAD_TYPE_ORDER.map((t) => ROAD_TYPES[t].buildingId))
const arbRoads = fc.array(fc.record({ type: arbRoad, connected: fc.boolean() }), { maxLength: 12 })
const arbShops = fc.array(
  fc.record({
    connected: fc.boolean(),
    status: fc.constantFrom("active" as const, "under_construction" as const),
    abandoned: fc.boolean(),
    suspended: fc.boolean(),
  }),
  { maxLength: 8 },
)

describe("Property 29: traffic load and congestion", () => {
  it("load is non-negative, matches config factors, and congestion is load > capacity", () => {
    fc.assert(
      fc.property(arbRoads, arbShops, fc.integer({ min: -50, max: 100_000 }), (roads, shops, population) => {
        const buildings = [
          ...roads.map((r, i) => mk(`r${i}`, r.type, { connected: r.connected })),
          ...shops.map((s, i) => mk(`s${i}`, COMMERCIAL, s)),
        ]
        const t = computeTraffic(buildings, population)
        const connectedRoads = buildings.filter((b) => b.id.startsWith("r") && b.connected)
        if (connectedRoads.length === 0) {
          expect(t.load).toEqual({})
          expect(t.congested).toEqual({})
          return
        }
        const active = shops.filter((s) => s.connected && s.status === "active" && !s.abandoned && !s.suspended).length
        const demand = Math.max(0, population) * TRAFFIC.loadPerResident + active * TRAFFIC.loadPerCommercialActivity
        expect(Object.keys(t.load).sort()).toEqual(connectedRoads.map((r) => r.id).sort())
        for (const r of connectedRoads) {
          expect(t.load[r.id]).toBeGreaterThanOrEqual(0)
          expect(t.load[r.id]).toBeCloseTo(demand / connectedRoads.length, 9)
          expect(t.congested[r.id]).toBe(t.load[r.id] > roadCapacity(r))
        }
      }),
      { numRuns: 100 },
    )
  })

  it("isCongested is true iff load is strictly greater than capacity", () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1000, noNaN: true }), fc.double({ min: 0, max: 1000, noNaN: true }), (l, c) => {
        expect(isCongested(l, c)).toBe(l > c)
        expect(isCongested(c, c)).toBe(false)
      }),
      { numRuns: 100 },
    )
  })

  it("a City with no Road_Segments has no load and no congestion", () => {
    expect(computeTraffic([mk("s", COMMERCIAL)], 1000)).toEqual({ load: {}, congested: {} })
  })
})
