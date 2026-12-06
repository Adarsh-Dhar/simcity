import { describe, expect, it } from "vitest"
import { DISASTERS } from "./config"
import { computeCoverage, createInitialCity, settle, zoneTaxPerHour, isOperational, defFor } from "./engine"
import {
  applyDisaster,
  applyScheduledDisasters,
  disasterForSlot,
  disasterSlot,
  repairAll,
  repairBuilding,
  repairCostFor,
  repairCostNow,
  scheduledDisasters,
  setDisastersEnabled,
  withinDisaster,
  type DisasterEvent,
} from "./disasters"
import type { Building, CityState } from "./types"

const T0 = Date.UTC(2024, 0, 1)

function mk(id: string, type: string, x: number, y: number, extra: Partial<Building> = {}): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [], ...extra }
}

function cityWith(buildings: Building[], extra: Partial<CityState> = {}): CityState {
  return { ...createInitialCity("acct-1", T0), buildings, simoleons: 100_000, ...extra }
}

const quake = (x: number, y: number, radius: number): DisasterEvent => ({ id: "disaster-test", slot: 0, at: T0, x, y, radius })

describe("disaster schedule (Req 28.4, 28.5)", () => {
  it("is deterministic for the same Account id and slot", () => {
    for (let s = 0; s < 200; s++) expect(disasterForSlot("acct-1", s)).toEqual(disasterForSlot("acct-1", s))
  })

  it("produces events inside their slot, inside the map, with a radius from Config", () => {
    const events = scheduledDisasters({ id: "acct-1", disastersEnabled: true }, 0, 400)
    expect(events.length).toBeGreaterThan(0)
    for (const e of events) {
      expect(disasterSlot(e.at)).toBe(e.slot)
      expect(e.radius).toBeGreaterThanOrEqual(DISASTERS.radiusRange[0])
      expect(e.radius).toBeLessThanOrEqual(DISASTERS.radiusRange[1])
    }
  })

  it("schedules nothing when Disasters are disabled", () => {
    expect(scheduledDisasters({ id: "acct-1", disastersEnabled: false }, 0, 400)).toEqual([])
    expect(scheduledDisasters({ id: "acct-1" }, 0, 400)).toEqual([])
  })
})

describe("damage (Req 28.6, 28.7, 28.12)", () => {
  it("damages exactly the buildings within the radius, boundary included", () => {
    const inside = mk("a", "farm", 13, 10)
    const edge = mk("b", "farm", 15, 10) // distance 5 == radius
    const outside = mk("c", "farm", 16, 10)
    const road = mk("r", "street", 11, 10)
    const city = cityWith([inside, edge, outside, road])
    const next = applyDisaster(city, quake(10, 10, 5))
    const damaged = next.buildings.filter((b) => b.damage).map((b) => b.id)
    expect(damaged.sort()).toEqual(["a", "b"])
    expect(next.buildings.find((b) => b.id === "a")!.damage!.repairCost).toBe(repairCostFor("farm"))
    expect(next.buildings).toHaveLength(city.buildings.length)
    expect(next.inventory).toEqual(city.inventory)
    expect(withinDisaster({ x: 15, y: 10 }, quake(10, 10, 5))).toBe(true)
    expect(withinDisaster({ x: 16, y: 10 }, quake(10, 10, 5))).toBe(false)
  })

  it("leaves the City unchanged when nothing is in range", () => {
    const city = cityWith([mk("far", "farm", 40, 40)])
    expect(applyDisaster(city, quake(5, 5, 3))).toBe(city)
  })

  it("settle applies a scheduled Disaster only when enabled", () => {
    let slot = 1
    while (!disasterForSlot("acct-1", slot)) slot++
    const e = disasterForSlot("acct-1", slot)!
    const farm = mk("f", "farm", e.x, e.y)
    const base = cityWith([farm], { lastSettledAt: e.at - 1000 })
    const on = settle({ ...base, disastersEnabled: true, lastDisasterSlot: slot - 1 }, e.at + 1000).state
    expect(on.buildings.find((b) => b.id === "f")?.damage?.disasterId).toBe(e.id)
    expect(on.lastDisasterSlot).toBe(slot)
    const off = settle(base, e.at + 1000).state
    expect(off.buildings.find((b) => b.id === "f")?.damage).toBeUndefined()
    // processing again does not re-damage or change anything
    expect(applyScheduledDisasters(on, e.at + 2000)).toBe(on)
  })

  it("enabling starts the schedule at the current slot", () => {
    const r = setDisastersEnabled(cityWith([]), true, T0 + 5 * DISASTERS.slotMs)
    expect(r.ok && r.state.disastersEnabled).toBe(true)
    expect(r.ok && r.state.lastDisasterSlot).toBe(disasterSlot(T0 + 5 * DISASTERS.slotMs))
  })
})

describe("damaged buildings contribute nothing (Req 28.10)", () => {
  const hall = mk("hall", "city_hall", 20, 20)

  it("is excluded from coverage and operation", () => {
    const cottage = mk("cot", "cottage", 24, 20)
    const farm = mk("farm", "farm", 24, 22)
    const power = mk("pwr", "wind_turbine", 22, 20)
    const water = mk("wat", "water_tower", 22, 22)
    const healthy = [hall, power, water, cottage, farm]
    const hurt = healthy.map((b) => (b.id === "cot" || b.id === "farm" ? { ...b, damage: { disasterId: "d", repairCost: 5 } } : b))
    expect(computeCoverage(healthy).served.power.has("cot")).toBe(true)
    const cov = computeCoverage(hurt)
    expect(cov.served.power.has("cot")).toBe(false)
    expect(isOperational(hurt[4], defFor(hurt[4])!, cov)).toBe(false)
  })

  it("earns no tax and produces nothing while damaged", () => {
    const zone = mk("z", "residential_zone", 24, 20, { residents: 10, tier: "residential_zone" })
    expect(zoneTaxPerHour(zone)).toBeGreaterThan(0)
    expect(zoneTaxPerHour({ ...zone, damage: { disasterId: "d", repairCost: 5 } })).toBe(0)

    const farm = mk("farm", "farm", 24, 22)
    const road = mk("road", "street", 24, 20)
    const water = mk("wat", "water_tower", 22, 20)
    const run = (b: Building) => settle(cityWith([hall, road, water, b], { lastSettledAt: T0 }), T0 + 3_600_000).state.buildings.find((x) => x.id === "farm")!.buffer
    expect(run(farm)).toBeGreaterThan(0)
    expect(run({ ...farm, damage: { disasterId: "d", repairCost: 5 } })).toBe(0)
  })
})

describe("repair (Req 28.8, 28.9, 28.11)", () => {
  it("restores the prior building and deducts the cost", () => {
    const farm = mk("f", "farm", 10, 10, { level: 2, buffer: 3, activeRecipeId: "x" })
    const city = cityWith([farm])
    const hit = applyDisaster(city, quake(10, 10, 3))
    const r = repairBuilding(hit, "f", T0, "key-repair-1")
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.state.buildings).toEqual(city.buildings)
    expect(r.state.simoleons).toBe(city.simoleons - repairCostFor("farm"))
  })

  it("rejects with insufficient_funds and changes nothing", () => {
    const hit = applyDisaster(cityWith([mk("f", "farm", 10, 10)], { simoleons: 0 }), quake(10, 10, 3))
    const r = repairBuilding(hit, "f", T0)
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.error.code).toBe("insufficient_funds")
    expect(hit.simoleons).toBe(0)
    expect(hit.buildings[0].damage).toBeDefined()
  })

  it("rejects unknown and undamaged buildings", () => {
    const city = cityWith([mk("f", "farm", 10, 10)])
    const missing = repairBuilding(city, "nope", T0)
    const fine = repairBuilding(city, "f", T0)
    expect(!missing.ok && missing.error.code).toBe("not_found")
    expect(!fine.ok && fine.error.code).toBe("invalid_state")
  })

  it("discounts repair under a fire or police network, rounded down", () => {
    const hall = mk("hall", "city_hall", 20, 20)
    const fire = mk("fire", "fire_station", 22, 22)
    const cottage = mk("cot", "cottage", 24, 20, { damage: { disasterId: "d", repairCost: 25 } })
    const far = mk("far", "cottage", 44, 44, { damage: { disasterId: "d", repairCost: 25 } })
    const road = mk("road", "street", 24, 22)
    const city = cityWith([hall, fire, cottage, far, road])
    const discount = Math.floor(25 * DISASTERS.serviceRepairDiscount)
    expect(repairCostNow(city, cottage)).toBe(25 - discount)
    expect(repairCostNow(city, far)).toBe(25)
    const r = repairBuilding(city, "cot", T0)
    expect(r.ok && r.state.simoleons).toBe(city.simoleons - (25 - discount))
  })

  it("repairAll reverses a Disaster apart from the spent Simoleons", () => {
    const city = cityWith([mk("a", "farm", 10, 10), mk("b", "cottage", 12, 12, { level: 3 }), mk("c", "farm", 30, 30)])
    const hit = applyDisaster(city, quake(10, 10, 4))
    expect(hit.buildings.filter((b) => b.damage)).toHaveLength(2)
    const r = repairAll(hit, T0)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.state.buildings).toEqual(city.buildings)
    expect(r.state.inventory).toEqual(city.inventory)
    expect(r.state.simoleons).toBeLessThan(city.simoleons)
  })
})
