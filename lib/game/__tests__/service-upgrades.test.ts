// Services 2.0 gameplay tests: service-building upgrades through engine.ts,
// capacity-by-level resolution, pooling, exhaustion and shared-city rules.
// Upgrade prices/capacities are community_reference values from the
// 19 Nov 2026 Services 2.0 chart (see lib/game/serviceLevels.catalogue.ts).
import { describe, expect, it } from "vitest"
import { BUILDING_BY_ID } from "../config"
import { computeCoverage, providerCapacityAtLevel } from "../coverage"
import { placeBuilding, settle, upgradeBuilding } from "../engine"
import { serviceCapacityAtLevel, serviceMaxLevel, serviceUpgradeCostAtLevel } from "../serviceLevels.catalogue"
import type { CityState } from "../types"
import { BASE_TIME, freshCity } from "../test-utils"
import { mk, zone } from "../../../tests/buildit-parity/lib/fixtures"
import { ownershipViolation } from "../../server/community"

const RICH = { level: 99, simoleons: 1_000_000 }

function richCity(id = "svc-upgrades"): CityState {
  return { ...freshCity(id, BASE_TIME), ...RICH }
}

function mustUpgrade(city: CityState, buildingId: string, now = BASE_TIME) {
  const res = upgradeBuilding(city, buildingId, now, `up-${buildingId}-${now}`)
  if (!res.ok) throw new Error(`upgrade ${buildingId} failed: ${res.error.code} ${res.error.message}`)
  return res.state
}

function cityWith(type: string, id = `b-${type}`, over = {}): CityState {
  return { ...richCity(), buildings: [mk(id, type, 0, 0, over)] }
}

// A city layout that satisfies placement rules for non-utility service
// buildings: City Hall, a street spine touching it, power + water providers.
function placementCity(): CityState {
  let city: CityState = { ...richCity("svc-place"), buildings: [] }
  const put = (type: string, x: number, y: number, now: number) => {
    const res = placeBuilding(city, { type, x, y, rotation: 0 }, now)
    if (!res.ok) throw new Error(`placing ${type} at ${x},${y}: ${res.error.code} ${res.error.message}`)
    city = res.state
  }
  put("city_hall", 18, 10, BASE_TIME)
  for (let x = 8; x <= 30; x += 2) put("dirt_road", x, 14, BASE_TIME)
  // Utilities skip the road-touch rule but still need unlocked land; placing
  // them beside the road keeps them connected for the pooled capacity nets.
  put("wind_turbine", 24, 16, BASE_TIME)
  put("water_tower", 28, 16, BASE_TIME)
  // finish construction so providers count as active/connected
  city = settle(city, BASE_TIME + 700_000).state
  return city
}

describe("service upgrade catalogue", () => {
  it("chart prices and capacities are exposed per level", () => {
    expect(serviceUpgradeCostAtLevel("wind_turbine", 2)).toBe(1750)
    expect(serviceUpgradeCostAtLevel("wind_turbine", 3)).toBe(2000)
    expect(serviceCapacityAtLevel("wind_turbine", 2)).toBe(12)
    expect(serviceMaxLevel("wind_turbine")).toBe(3)
  })

  it("area-service max levels use the EA-announced post-update maximums", () => {
    // Small +2, Basic +3, Deluxe +2 (EA July 2026 announcement).
    expect(serviceMaxLevel("fire_post")).toBe(5)
    expect(serviceMaxLevel("fire_station")).toBe(8)
    expect(serviceMaxLevel("fire_hq")).toBe(10)
    expect(serviceMaxLevel("police_kiosk")).toBe(5)
    expect(serviceMaxLevel("police_station")).toBe(8)
    expect(serviceMaxLevel("police_hq")).toBe(10)
    expect(serviceMaxLevel("first_aid_post")).toBe(5)
    expect(serviceMaxLevel("clinic")).toBe(8)
    expect(serviceMaxLevel("hospital")).toBe(10)
  })

  it("announced extension levels keep null capacity and price", () => {
    expect(serviceCapacityAtLevel("fire_post", 4)).toBeNull()
    expect(serviceUpgradeCostAtLevel("fire_post", 4)).toBeNull()
    expect(serviceCapacityAtLevel("fire_hq", 10)).toBeNull()
    // Published levels still resolve exactly.
    expect(serviceCapacityAtLevel("fire_post", 3)).toBe(200)
    expect(serviceCapacityAtLevel("hospital", 8)).toBe(2500)
  })

  it("earthday_solar is an explicit single-level building", () => {
    expect(serviceMaxLevel("earthday_solar")).toBe(1)
    expect(serviceCapacityAtLevel("earthday_solar", 1)).toBe(28)
  })
})

describe("upgradeBuilding on capacity services", () => {
  it.each([
    ["wind_turbine", 1750, 6, 12],
    ["power_plant", 1250, 10, 25],
    ["water_tower", 4500, 10, 30],
    ["septic_tank", 3500, 55, 90],
    ["sewage_outlet", 5000, 90, 160],
    ["compost_site", 3500, 55, 90],
    ["garbage_dump", 11000, 135, 315],
    ["garbage_incinerator", 20000, 110, 340],
  ])("%s upgrades 1->2 for the chart price and gains capacity", (type, cost, cap1, cap2) => {
    const city = cityWith(type)
    const res = upgradeBuilding(city, `b-${type}`, BASE_TIME, `k-${type}`)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    const b = res.state.buildings[0]
    expect(b.pendingLevel).toBe(2)
    expect(b.endsAt).toBe(BASE_TIME + BUILDING_BY_ID.get(type)!.buildSeconds * 1000)
    // Treasury accounting: exact chart price deducted, ledger records it.
    expect(res.state.simoleons).toBe(RICH.simoleons - cost)
    expect(res.state.ledger.at(-1)?.kind).toBe("upgrade_cost")
    // Capacity is unchanged until the timer finishes.
    expect(providerCapacityAtLevel(b, BUILDING_BY_ID.get(type)!, (type === "water_tower" ? "water" : type.includes("septic") || type.includes("sewage") ? "sewage" : type.includes("compost") || type.includes("garbage") ? "garbage" : "power"))).toBe(cap1)
    // After the construction timer the level — and capacity — advance.
    const done = settle(res.state, BASE_TIME + BUILDING_BY_ID.get(type)!.buildSeconds * 1000 + 1).state
    const upgraded = done.buildings[0]
    expect(upgraded.level).toBe(2)
    expect(upgraded.pendingLevel).toBeUndefined()
    const kind = type === "water_tower" ? "water" : /septic|sewage/.test(type) ? "sewage" : /compost|garbage/.test(type) ? "garbage" : "power"
    expect(providerCapacityAtLevel(upgraded, BUILDING_BY_ID.get(type)!, kind as never)).toBe(cap2)
    expect(serviceCapacityAtLevel(type, upgraded.level)).toBe(cap2)
  })

  it("a second upgrade uses the next chart price", () => {
    const city = cityWith("wind_turbine", "wt", { level: 2 })
    const res = upgradeBuilding(city, "wt", BASE_TIME, "wt-2")
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.state.simoleons).toBe(RICH.simoleons - 2000)
    expect(res.state.buildings[0].pendingLevel).toBe(3)
  })

  it("rejects upgrades at max level, when unaffordable, and while one is running", () => {
    const maxed = cityWith("wind_turbine", "wt", { level: 3 })
    const r1 = upgradeBuilding(maxed, "wt", BASE_TIME, "k1")
    expect(!r1.ok && r1.error.code).toBe("limit_reached")

    const poor = { ...cityWith("wind_turbine", "wt"), simoleons: 100 }
    const r2 = upgradeBuilding(poor, "wt", BASE_TIME, "k2")
    expect(!r2.ok && r2.error.code).toBe("unaffordable")

    const running = cityWith("wind_turbine", "wt", { pendingLevel: 2, endsAt: BASE_TIME + 1000 })
    const r3 = upgradeBuilding(running, "wt", BASE_TIME, "k3")
    expect(!r3.ok && r3.error.code).toBe("under_construction")
  })

  it("rejects upgrades into unpublished area-service levels", () => {
    // fire_post chart ends at level 3; EA adds 2 more levels with no published price.
    const city = cityWith("fire_post", "fp", { level: 3 })
    const res = upgradeBuilding(city, "fp", BASE_TIME, "fp-4")
    expect(!res.ok && res.error.code).toBe("invalid_state")
    // ...but the announced maximum is still respected at the top.
    const top = cityWith("fire_post", "fp", { level: 5 })
    const res2 = upgradeBuilding(top, "fp", BASE_TIME, "fp-6")
    expect(!res2.ok && res2.error.code).toBe("limit_reached")
  })
})

describe("upgradeBuilding on area services", () => {
  it.each([
    ["fire_post", 2250, 50, 125],
    ["fire_station", 2500, 100, 175],
    ["fire_hq", 5250, 200, 500],
    ["police_kiosk", 3500, 100, 150],
    ["police_station", 4250, 200, 300],
    ["police_hq", 8500, 250, 750],
    ["first_aid_post", 4600, 100, 150],
    ["clinic", 5200, 200, 300],
    ["hospital", 8300, 250, 750],
  ])("%s upgrades 1->2 for the chart price and gains capacity", (type, cost, cap1, cap2) => {
    const kind = BUILDING_BY_ID.get(type)!.service!.kind
    const city = cityWith(type)
    const res = upgradeBuilding(city, `b-${type}`, BASE_TIME, `k-${type}`)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.state.simoleons).toBe(RICH.simoleons - cost)
    const done = settle(res.state, BASE_TIME + BUILDING_BY_ID.get(type)!.buildSeconds * 1000 + 1).state
    const upgraded = done.buildings[0]
    expect(upgraded.level).toBe(2)
    expect(providerCapacityAtLevel(upgraded, BUILDING_BY_ID.get(type)!, kind as never)).toBe(cap2)
    void cap1
  })
})

describe("capacity pooling and exhaustion", () => {
  it("two turbines pool their level-scaled capacity on the power network", () => {
    const city = [
      mk("w1", "wind_turbine", 0, 0, { level: 1 }),
      mk("w2", "wind_turbine", 4, 0, { level: 3 }),
      mk("r0", "street", 2, 0), mk("r1", "street", 2, 2),
      zone("z1", 4, 0),
    ]
    const cov = computeCoverage(city)
    // 6 (L1) + 20 (L3) pooled through the road network.
    expect(cov.load["w1"].capacity + cov.load["w2"].capacity).toBe(26)
  })

  it("demand beyond pooled capacity leaves zones unserved", () => {
    // One level-1 turbine (6 units) vs a stage-6 residential zone demanding 35.
    const city = [
      mk("w1", "wind_turbine", 0, 0, { level: 1 }),
      mk("r0", "street", 2, 0), mk("r1", "street", 2, 2),
      zone("z1", 4, 0, "residential_zone", { evolutionStage: 5, residents: 1836 }),
    ]
    const cov = computeCoverage(city)
    // One level-1 turbine (6 units) vs a stage-6 residential zone demanding 35.
    expect(cov.load["w1"].capacity).toBe(6)
    expect(cov.unserved.power).toContain("z1")
  })
})

describe("placement", () => {
  it("places and upgrades a power building through the real action path", () => {
    let city = placementCity()
    const t1 = BASE_TIME + 700_000
    const res = placeBuilding(city, { type: "wind_turbine", x: 8, y: 16, rotation: 0 }, t1, "place-wt")
    expect(res.ok).toBe(true)
    if (!res.ok) return
    city = res.state
    const placed = city.buildings.find((b) => b.type === "wind_turbine" && b.x === 8)!
    expect(placed.status).toBe("under_construction")
    city = settle(city, t1 + 200_000).state
    const active = city.buildings.find((b) => b.id === placed.id)!
    expect(active.status).toBe("active")
    const up = upgradeBuilding(city, placed.id, t1 + 200_000, "up-wt")
    expect(up.ok).toBe(true)
    if (!up.ok) return
    expect(up.state.buildings.find((b) => b.id === placed.id)!.pendingLevel).toBe(2)
  })

  it("places a fire station next to a connected road with power and water", () => {
    const city = placementCity()
    const res = placeBuilding(city, { type: "fire_post", x: 8, y: 16, rotation: 0 }, BASE_TIME + 700_000, "place-fp")
    expect(res.ok).toBe(true)
  })

  it("announced Compact/Central buildings are not placeable", () => {
    const city = placementCity()
    for (const type of ["compact_fire_station", "central_fire_station", "compact_health_clinic"]) {
      const res = placeBuilding(city, { type, x: 8, y: 30, rotation: 0 }, BASE_TIME + 700_000, `place-${type}`)
      expect(res.ok).toBe(false)
    }
  })
})

describe("shared-city rules", () => {
  it("level changes require ownership; moderators are exempt", () => {
    const before = cityWith("wind_turbine", "wt", { ownerId: "alice" })
    const upgraded = mustUpgrade(before, "wt")
    // pendingLevel changed -> only the owner (or a mod) may do this.
    expect(ownershipViolation(before, upgraded, "bob", false)?.code).toBeTruthy()
    expect(ownershipViolation(before, upgraded, "alice", false)).toBeNull()
    expect(ownershipViolation(before, upgraded, "bob", true)).toBeNull()
  })
})
