import { describe, it, expect } from "vitest"
import fc from "fast-check"
import { ROAD_TYPES, ROAD_TYPE_ORDER } from "../config"
import { upgradeRoad } from "../engine"
import { BASE_TIME, freshCity } from "../test-utils"
import type { Building, CityState } from "../types"

// Feature: simcity-buildit-parity, Property 33: Road upgrade gating and transition

function cityWithRoad(typeIdx: number, level: number, simoleons: number): { city: CityState; road: Building } {
  const road: Building = {
    id: "road-under-test",
    type: ROAD_TYPES[ROAD_TYPE_ORDER[typeIdx]].buildingId,
    x: 10,
    y: 10,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: false,
    jobs: [],
  } as Building
  return { city: { ...freshCity(), level, simoleons, buildings: [road] }, road }
}

describe("Property 33: Road upgrade gating and transition", () => {
  it("upgrades, rejects, and leaves state unchanged on rejection", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: ROAD_TYPE_ORDER.length - 1 }),
        fc.integer({ min: 1, max: 60 }),
        fc.integer({ min: 0, max: 200 }),
        (typeIdx, level, simoleons) => {
          const { city, road } = cityWithRoad(typeIdx, level, simoleons)
          const result = upgradeRoad(city, road.id, BASE_TIME + 1000)
          const nextId = ROAD_TYPE_ORDER[typeIdx + 1]

          if (!nextId) {
            expect(result.ok).toBe(false)
            if (!result.ok) expect(result.error.code).toBe("invalid_state")
          } else {
            const next = ROAD_TYPES[nextId]
            if (level < next.unlockLevel) {
              expect(result.ok).toBe(false)
              if (!result.ok) expect(result.error.code).toBe("locked")
            } else if (simoleons < next.upgradeCost) {
              expect(result.ok).toBe(false)
              if (!result.ok) expect(result.error.code).toBe("unaffordable")
            } else {
              expect(result.ok).toBe(true)
              if (result.ok) {
                const upgraded = result.state.buildings.find((b) => b.id === road.id)
                expect(upgraded?.type).toBe(next.buildingId)
                expect(result.state.simoleons).toBe(simoleons - next.upgradeCost)
              }
            }
          }

          if (!result.ok) {
            expect(city.simoleons).toBe(simoleons)
            expect(city.buildings[0]).toEqual(road)
          }
        },
      ),
      { numRuns: 200 },
    )
  })
})
