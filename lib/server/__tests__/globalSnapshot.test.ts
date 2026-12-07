import { describe, expect, it } from "vitest"
import { createInitialCity } from "../../game/engine"
import type { CityState } from "../../game/types"
import { buildGlobalSnapshot, GLOBAL_SNAPSHOT_SCHEMA_VERSION } from "../globalSnapshot"

function city(): CityState {
  return createInitialCity("test-city", 1_700_000_000_000) as CityState
}

describe("buildGlobalSnapshot", () => {
  it("emits only allowlisted public fields", () => {
    const snap = buildGlobalSnapshot(city(), { cityName: "Testville", activity: [{ at: 1, kind: "build", summary: "built X" }] })
    const allowed = new Set(["schemaVersion", "cityName", "level", "population", "happiness", "specialisation", "category", "stats", "buildings", "milestones", "activity"])
    for (const key of Object.keys(snap)) expect(allowed.has(key)).toBe(true)
    expect(snap.schemaVersion).toBe(GLOBAL_SNAPSHOT_SCHEMA_VERSION)
  })

  it("contains no private member/wallet/session data", () => {
    const state = city()
    state.simoleons = 999_999
    state.cityCash = 5_000
    const snap = buildGlobalSnapshot(state, { cityName: "Richville" })
    const raw = JSON.stringify(snap)
    for (const forbidden of ["simoleons", "cityCash", "wallet", "ledger", "inventory", "specialItems", "ownerId", "username", "idempotencyKeys"]) {
      expect(raw).not.toContain(forbidden)
    }
    // buildings carry only public render fields
    for (const b of snap.buildings as Record<string, unknown>[]) {
      expect(Object.keys(b).sort()).toEqual(["id", "level", "rotation", "type", "x", "y"])
    }
  })

  it("bounds buildings, milestones and activity", () => {
    const state = city()
    state.buildings = Array.from({ length: 3000 }, (_, i) => ({
      id: `b${i}`, type: "house", x: i % 60, y: Math.floor(i / 60), rotation: 0, level: 1,
      status: "active", endsAt: null, buffer: 0, connected: true, jobs: [],
    })) as CityState["buildings"]
    const snap = buildGlobalSnapshot(state, {
      cityName: "Bigville",
      activity: Array.from({ length: 100 }, (_, i) => ({ at: i, kind: "k", summary: `e${i}` })),
    })
    expect((snap.buildings as unknown[]).length).toBeLessThanOrEqual(2000)
    expect((snap.activity as unknown[]).length).toBeLessThanOrEqual(50)
    expect((snap.milestones as unknown[]).length).toBeLessThanOrEqual(100)
  })
})
