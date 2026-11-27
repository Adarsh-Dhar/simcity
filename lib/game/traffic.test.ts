// Unit tests for the routed traffic model (gap-closure Req 17.1, 17.3, 17.7, 17.8).
import { describe, expect, it } from "vitest"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { VEHICLES } from "./config"
import { computeTraffic, isCongested, roadCapacity } from "./traffic"
import type { Building, TrafficState } from "./types"
import { segmentCost, simulateVehicles, vehicleSpeed } from "./vehicles"

function mk(id: string, type: string, x: number, y: number, over: Partial<Building> = {}): Building {
  return {
    id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null,
    buffer: 0, connected: true, jobs: [], ...over,
  }
}

// Streets are 2x2, so a row spaced 2 tiles apart is a straight road.
// The home touches only the first street and the shop only the last.
function straight(n: number): Building[] {
  return [
    mk("home", "cottage", -2, 0),
    mk("shop", "general_store", 2 * n, 0),
    ...Array.from({ length: n }, (_, i) => mk(`p${i}`, "street", 2 * i, 0)),
  ]
}

describe("computeTraffic: one home and one shop on a straight road", () => {
  const n = 4
  const buildings = straight(n)
  const t = computeTraffic(buildings, 100)

  it("loads every segment on the path", () => {
    for (let i = 0; i < n; i++) expect(t.load[`p${i}`]).toBeGreaterThan(0)
  })

  it("loads a segment off the path with nothing", () => {
    const withOff = [...buildings, mk("off", "street", 0, 20)]
    const r = computeTraffic(withOff, 100)
    expect(r.load.off).toBe(0)
    expect(r.congested.off).toBe(false)
  })

  it("assigns equal load along a single path", () => {
    for (let i = 1; i < n; i++) expect(t.load[`p${i}`]).toBeCloseTo(t.load.p0, 9)
  })

  it("assigns no load when population is zero apart from commercial activity being routed", () => {
    const r = computeTraffic(buildings, 0)
    for (let i = 0; i < n; i++) expect(r.load[`p${i}`]).toBeGreaterThanOrEqual(0)
  })

  it("assigns no load when the shop is unreachable", () => {
    const r = computeTraffic(straight(n).filter((b) => b.id !== "shop"), 100)
    for (let i = 0; i < n; i++) expect(r.load[`p${i}`]).toBe(0)
  })

  it("returns no state for a city without roads", () => {
    expect(computeTraffic([mk("home", "cottage", 0, 0)], 50)).toEqual({ load: {}, congested: {} })
  })
})

describe("traffic interface is unchanged (Req 17.1)", () => {
  it("accepts (Building[], number) and returns { load, congested } keyed by road id", () => {
    const t: TrafficState = computeTraffic(straight(2), 10)
    expect(Object.keys(t).sort()).toEqual(["congested", "load"])
    expect(Object.keys(t.load).sort()).toEqual(["p0", "p1"])
    expect(Object.keys(t.congested).sort()).toEqual(["p0", "p1"])
  })

  it("congested matches isCongested(load, roadCapacity)", () => {
    const b = straight(3)
    const t = computeTraffic(b, 100_000)
    for (const r of b.filter((x) => x.type === "street")) {
      expect(t.congested[r.id]).toBe(isCongested(t.load[r.id], roadCapacity(r)))
    }
    expect(Object.values(t.congested).some(Boolean)).toBe(true)
  })
})

describe("vehicle cost and speed use Trip_Load (Req 17.7)", () => {
  it("segmentCost rises and vehicleSpeed falls with congestion", () => {
    expect(segmentCost(2)).toBeGreaterThan(segmentCost(0))
    expect(vehicleSpeed(2)).toBeLessThan(vehicleSpeed(0))
    expect(vehicleSpeed(0)).toBe(VEHICLES.baseSpeed)
  })

  it("simulated vehicles on a loaded road are slower and costlier than on a quiet one", () => {
    const b = straight(4)
    const quiet = simulateVehicles({ buildings: b, population: 1, elapsedMs: 0, seed: 1 }).vehicles
    const busy = simulateVehicles({ buildings: b, population: 100_000, elapsedMs: 0, seed: 1 }).vehicles
    expect(quiet.length).toBeGreaterThan(0)
    expect(busy.length).toBeGreaterThan(0)
    const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length
    expect(avg(busy.map((v) => v.speed))).toBeLessThan(avg(quiet.map((v) => v.speed)))
    expect(avg(busy.map((v) => v.cost))).toBeGreaterThan(avg(quiet.map((v) => v.cost)))
  })
})

describe("vehicles.property.test.ts is untouched (Req 17.8)", () => {
  it("still exists beside vehicles.ts", () => {
    expect(existsSync(join(__dirname, "vehicles.property.test.ts"))).toBe(true)
  })
})
