// Maxis Manor as a placeable building: coverage from `services`, purchase-gated placement.
import { describe, expect, it } from "vitest"
import { MAXIS_MANOR_BUILDING_ID } from "../maxisManor.catalogue"
import { computeServiceCoverage } from "../coverage"
import { createInitialCity, placeBuilding, validatePlacement } from "../engine"
import type { Building, CityState } from "../types"

function mk(id: string, type: string, x: number, y: number): Building {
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
  } as Building
}

/** Founds a city (City Hall plus a connecting road) so buildings can touch the road network. */
function foundedCity(): CityState {
  let city: CityState = { ...createInitialCity("manor-test", 1_000_000), buildings: [], simoleons: 10_000_000, level: 60 }
  const hall = placeBuilding(city, { type: "city_hall", x: 20, y: 20 }, 1_000)
  if (!hall.ok) throw new Error(`city hall placement failed: ${JSON.stringify(hall)}`)
  city = hall.state
  const hallBuilding = city.buildings.find((b) => b.type === "city_hall")!
  for (let y = hallBuilding.y - 4; y < hallBuilding.y + 8; y += 2) {
    for (let x = hallBuilding.x - 4; x < hallBuilding.x + 8; x += 2) {
      const road = placeBuilding(city, { type: "street", x, y }, 1_000)
      if (road.ok) {
        city = road.state
        if (city.buildings.some((b) => b.type === "street" && b.connected)) return city
      }
    }
  }
  throw new Error("road placement failed")
}

/** A founded city with an active Vu Tower and `owned` purchased Manors. */
function manorCity(owned: number): CityState {
  const base = foundedCity()
  const withTower: CityState = {
    ...base,
    maxisManor: owned > 0 ? { level: owned, unlockedAt: 1_000 } : undefined,
    buildings: [
      ...base.buildings,
      mk("vu-tower", "vu_tower", 30, 30),
    ],
  }
  return withTower
}

function findSpot(city: CityState): { x: number; y: number } {
  for (let y = 0; y < 80; y++) {
    for (let x = 0; x < 80; x++) {
      if (validatePlacement(city, { type: MAXIS_MANOR_BUILDING_ID, x, y }) === null) return { x, y }
    }
  }
  throw new Error("no valid Maxis Manor spot found in fixture city")
}

describe("Maxis Manor placement and coverage", () => {
  it("a placed Manor covers houses in range for fire, police and clinic", () => {
    const buildings = [mk("manor", MAXIS_MANOR_BUILDING_ID, 10, 10), mk("house", "cottage", 12, 10)]
    const cov = computeServiceCoverage(buildings)
    expect(cov.fire).toBe(100)
    expect(cov.police).toBe(100)
    expect(cov.health).toBe(100)
  })

  it("rejects placement when no Manor was bought", () => {
    const city = manorCity(0)
    const err = validatePlacement(city, { type: MAXIS_MANOR_BUILDING_ID, x: 10, y: 10 })
    expect(err?.code).toBe("locked")
  })

  it("places one Manor per purchase and rejects extras", () => {
    const city = manorCity(1)
    const spot = findSpot(city)
    const placed = placeBuilding(city, { type: MAXIS_MANOR_BUILDING_ID, ...spot }, 2_000)
    expect(placed.ok).toBe(true)
    if (!placed.ok) return
    expect(placed.state.buildings.filter((b) => b.type === MAXIS_MANOR_BUILDING_ID)).toHaveLength(1)
    // A second Manor exceeds the single purchase (the purchase check runs before footprint checks).
    const second = validatePlacement(placed.state, { type: MAXIS_MANOR_BUILDING_ID, ...spot })
    expect(second?.code).toBe("locked")
  })

  it("rejects placement without a completed Vu Tower even when a Manor was bought", () => {
    const base = foundedCity()
    const city: CityState = { ...base, level: 60, maxisManor: { level: 1, unlockedAt: 1_000 } }
    const err = validatePlacement(city, { type: MAXIS_MANOR_BUILDING_ID, x: 10, y: 10 })
    expect(err?.code).toBe("locked")
  })
})
