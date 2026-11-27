import { describe, expect, it } from "vitest"
import { bulldozeBuilding, createInitialCity, demolishBuilding } from "./engine"
import { SKY_BRIDGE_COST, SKY_BRIDGE_MAX_SPAN, SKY_BRIDGE_QUALIFYING_LEVEL } from "./omega.catalogue"
import { dispatchDroneIfAvailable, removeSkyBridgesAnchoredTo, requestSkyBridge } from "./omegaServices"
import { BASE_TIME } from "./test-utils"
import type { Building, CityState } from "./types"

function omegaBuilding(id: string, x: number, y: number, level = SKY_BRIDGE_QUALIFYING_LEVEL): Building {
  return { id, type: "omega_pod", x, y, level, status: "active", connected: true, rotation: 0, jobs: [] } as unknown as Building
}

function cityWith(...bs: Building[]): CityState {
  const base = createInitialCity("sky", BASE_TIME)
  return {
    ...base,
    simoleons: 1_000_000,
    buildings: [...base.buildings, ...bs],
    omega: { buildings: Object.fromEntries(bs.map((b) => [b.id, { level: b.level }])), neoSimoleons: 0, neoBankAccrual: 0, skyBridges: [], drones: [] },
  }
}

describe("requestSkyBridge (Req 8.3 to 8.9)", () => {
  const a = omegaBuilding("a", 10, 10)
  const b = omegaBuilding("b", 14, 10)

  it("creates the bridge and debits the cost once, also on a repeated key", () => {
    const city = cityWith(a, b)
    const r = requestSkyBridge(city, "a", "b", BASE_TIME, "k1")
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.state.simoleons).toBe(city.simoleons - SKY_BRIDGE_COST)
    expect(r.state.omega!.skyBridges).toHaveLength(1)
    const again = requestSkyBridge(r.state, "a", "b", BASE_TIME, "k1")
    expect(again.ok && again.state).toEqual(r.state)
  })

  it("rejects same anchor, duplicate pair, low level, long span and low balance without change", () => {
    const city = cityWith(a, b, omegaBuilding("low", 10, 14, 1), omegaBuilding("far", 10 + SKY_BRIDGE_MAX_SPAN + 5, 10))
    expect(requestSkyBridge(city, "a", "a", BASE_TIME).ok).toBe(false)
    const low = requestSkyBridge(city, "a", "low", BASE_TIME)
    expect(!low.ok && "failing" in low && low.failing?.map((f) => f.buildingId)).toEqual(["low"])
    const far = requestSkyBridge(city, "a", "far", BASE_TIME)
    expect(!far.ok && "maxSpan" in far && far.maxSpan).toBe(SKY_BRIDGE_MAX_SPAN)
    expect(requestSkyBridge({ ...city, simoleons: 0 }, "a", "b", BASE_TIME).ok).toBe(false)
    const built = requestSkyBridge(city, "a", "b", BASE_TIME)
    if (!built.ok) throw new Error("build failed")
    expect(requestSkyBridge(built.state, "b", "a", BASE_TIME).ok).toBe(false)
  })

  it("removes the bridge when an anchor is demolished or bulldozed", () => {
    const built = requestSkyBridge(cityWith(a, b), "a", "b", BASE_TIME)
    if (!built.ok) throw new Error("build failed")
    expect(removeSkyBridgesAnchoredTo(built.state, "a").city.omega!.skyBridges).toHaveLength(0)
    for (const fn of [demolishBuilding, bulldozeBuilding]) {
      const r = fn(built.state, "b", BASE_TIME)
      expect(r.ok && r.state.omega!.skyBridges).toEqual([])
    }
  })
})

describe("dispatchDroneIfAvailable (Req 8.1, 8.2)", () => {
  it("leaves the city unchanged when the tile has no ControlNet coverage", () => {
    const city = cityWith(omegaBuilding("a", 10, 10))
    expect(dispatchDroneIfAvailable(city, "fire-1", { x: 10, y: 10 }, BASE_TIME)).toBe(city)
  })
})
