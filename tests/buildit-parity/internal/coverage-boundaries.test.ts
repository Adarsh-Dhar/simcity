import { describe, expect, it } from "vitest"
import { SERVICE_NETWORKS } from "@/lib/game/config"
import { computeCoverage } from "@/lib/game/coverage"
import { mk, zone } from "../lib/fixtures"
import { NETWORK_FEATURES, rig } from "../scenarios/services.scenarios"
import { SCENARIO_BY_ID } from "../lib/registry"

// Layer 1: the app is internally consistent. These do NOT say the numbers match SimCity BuildIt.

describe.each(NETWORK_FEATURES)("$feature provider behaviour", ({ network, net, feature }) => {
  const sc = SCENARIO_BY_ID.get(`service.${feature}.provider`)!
  for (const b of SERVICE_NETWORKS[network].buildings) {
    it(`${b.id}: never serves more homes than its capacity, and serves up to capacity when enough homes are in range`, () => {
      const m = sc.measure({ building: b.id })
      expect(m.capacity).toBeGreaterThan(0)
      expect(m.homes_supported).toBeLessThanOrEqual(m.capacity as number)
      expect(m.homes_supported).toBe(m.capacity) // sites are plentiful inside every provider's range
    })
    it(`${b.id}: coverage is contiguous (no holes) and ends within one footprint of the configured range`, () => {
      const served: boolean[] = []
      for (let dx = 2; dx <= 40; dx++) {
        const cov = computeCoverage([...rig(b.id), zone("z", 60 + dx, 60)])
        served.push(cov.served[net].has("z"))
      }
      const last = served.lastIndexOf(true)
      expect(last, "provider serves nothing").toBeGreaterThanOrEqual(0)
      expect(served.slice(0, last + 1).every(Boolean)).toBe(true)
      const maxDx = last + 2
      expect(maxDx).toBeGreaterThanOrEqual(b.range - 1)
      expect(maxDx).toBeLessThanOrEqual(b.range + 3)
    })
  }
})

describe("capacity is shared first-come by distance, deterministically", () => {
  it("one extra home beyond capacity is left unserved, and repeated runs agree", () => {
    const cap = SERVICE_NETWORKS.fire.buildings[0].capacity
    const zones = Array.from({ length: cap + 1 }, (_, i) => zone(`z${String(i).padStart(3, "0")}`, 60 + 2 * (i % 5) - 4, 60 + 2 * Math.floor(i / 5) + 2))
    const run = () => computeCoverage([mk("provider", SERVICE_NETWORKS.fire.buildings[0].id, 60, 60), ...zones]).served.fire.size
    expect(run()).toBe(cap)
    expect(run()).toBe(cap)
  })
  it("a suspended provider serves nobody", () => {
    const cov = computeCoverage([mk("p", "fire_station", 60, 60, { suspended: true }), zone("z", 62, 60)])
    expect(cov.served.fire.has("z")).toBe(false)
  })
  it("an unconnected provider serves nobody", () => {
    const cov = computeCoverage([mk("p", "fire_station", 60, 60, { connected: false }), zone("z", 62, 60)])
    expect(cov.served.fire.has("z")).toBe(false)
  })
})
