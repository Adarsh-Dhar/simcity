import { describe, it, expect } from "vitest"
import fc from "fast-check"
import { ROAD_TYPES, ROAD_TYPE_ORDER, STREETCARS } from "../config"
import { upgradeRoad } from "../engine"
import { findStreetcarLines, isServedByStreetcar, simulateStreetcars, streetcarDemandMultiplier, zoneRoadDemand } from "../streetcars"
import { BASE_TIME, freshCity } from "../test-utils"
import type { Building } from "../types"

function piece(id: string, type: string, x: number, y: number, extra: Partial<Building> = {}): Building {
  return {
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
    ...extra,
  } as Building
}

/** A horizontal row of touching 2x2 pieces; first and last are stops, middle ones are stops or track. */
function rowLine(middle: boolean[]): Building[] {
  const kinds = [true, ...middle, true]
  return kinds.map((isStop, i) => piece(`p${String(i).padStart(2, "0")}`, isStop ? STREETCARS.stopBuildingId : STREETCARS.trackBuildingId, 2 * i, 0))
}

function distToSegment(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

// Feature: buildit-parity-completion, Property 67: An active Streetcar_Line runs a Streetcar between its stops
describe("Property 67: An active Streetcar_Line runs a Streetcar between its stops", () => {
  // **Validates: Requirements 20.2**
  it("runs one Streetcar that stays on the stop polyline at all times", () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { maxLength: 6 }), fc.integer({ min: 0, max: 10_000_000 }), (middle, elapsed) => {
        const buildings = rowLine(middle)
        const lines = findStreetcarLines(buildings)
        expect(lines).toHaveLength(1)
        expect(lines[0].stopIds.length).toBeGreaterThanOrEqual(2)

        const cars = simulateStreetcars(buildings, elapsed)
        expect(cars).toHaveLength(1)
        const { path } = lines[0]
        const pos = cars[0].position
        const onLine = path.slice(1).some((p, i) => distToSegment(pos, path[i], p) < 1e-6)
        expect(onLine).toBe(true)
      }),
      { numRuns: 150 },
    )
  })

  it("runs no Streetcar when fewer than two stops are connected", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 5 }), (tracks) => {
        const buildings = [piece("s0", STREETCARS.stopBuildingId, 0, 0)]
        for (let i = 0; i < tracks; i++) buildings.push(piece(`t${i}`, STREETCARS.trackBuildingId, 2 * (i + 1), 0))
        expect(simulateStreetcars(buildings, 5000)).toHaveLength(0)
      }),
      { numRuns: 100 },
    )
  })
})

// Feature: buildit-parity-completion, Property 68: Streetcar service reduces served zones' road demand
describe("Property 68: Streetcar service reduces served zones' road demand", () => {
  // **Validates: Requirements 20.3**
  it("scales a served zone's demand by the configured factor and leaves unserved demand unchanged", () => {
    fc.assert(
      fc.property(
        fc.array(fc.boolean(), { maxLength: 4 }),
        fc.integer({ min: 1, max: 500 }),
        fc.integer({ min: 0, max: 6 }),
        (middle, residents, offset) => {
          const line = rowLine(middle)
          const zone = piece("zone", "cottage", offset, 4, { residents } as Partial<Building>)
          const withLine = [...line, zone]

          expect(isServedByStreetcar(zone, withLine)).toBe(true)
          expect(zoneRoadDemand(residents, true)).toBeCloseTo(residents * STREETCARS.demandReductionFactor, 9)
          expect(streetcarDemandMultiplier(withLine)).toBeCloseTo(STREETCARS.demandReductionFactor, 9)

          expect(isServedByStreetcar(zone, [zone])).toBe(false)
          expect(zoneRoadDemand(residents, false)).toBe(residents)
          expect(streetcarDemandMultiplier([zone])).toBe(1)
        },
      ),
      { numRuns: 100 },
    )
  })
})

// Feature: buildit-parity-completion, Property 70: Road upgrade is a capacity-and-cost transition bounded by the top tier
describe("Property 70: Road upgrade is a capacity-and-cost transition bounded by the top tier", () => {
  // **Validates: Requirements 20.5, 20.6**
  it("moves to the next type's capacity and charges its cost; rejects at the top tier", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: ROAD_TYPE_ORDER.length - 1 }), fc.integer({ min: 1000, max: 5000 }), (idx, simoleons) => {
        const road = piece("road-under-test", ROAD_TYPES[ROAD_TYPE_ORDER[idx]].buildingId, 10, 10)
        const city = { ...freshCity(), level: 60, simoleons, buildings: [road] }
        const result = upgradeRoad(city, road.id, BASE_TIME + 1000)
        const nextId = ROAD_TYPE_ORDER[idx + 1]

        if (!nextId) {
          expect(result.ok).toBe(false)
          expect(city.buildings[0]).toEqual(road)
          expect(city.simoleons).toBe(simoleons)
          return
        }
        const next = ROAD_TYPES[nextId]
        expect(result.ok).toBe(true)
        if (!result.ok) return
        const upgraded = result.state.buildings.find((b) => b.id === road.id)
        const upgradedDef = ROAD_TYPE_ORDER.map((t) => ROAD_TYPES[t]).find((d) => d.buildingId === upgraded?.type)
        expect(upgradedDef?.trafficCapacity).toBe(next.trafficCapacity)
        expect(next.trafficCapacity).toBeGreaterThan(ROAD_TYPES[ROAD_TYPE_ORDER[idx]].trafficCapacity)
        expect(result.state.simoleons).toBe(simoleons - next.upgradeCost)
      }),
      { numRuns: 100 },
    )
  })
})
