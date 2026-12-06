import { describe, expect, it } from "vitest"
import { BUILDING_BY_ID, ROAD_TYPES, ROAD_TYPE_ORDER } from "@/lib/game/config"
import { isCongested } from "@/lib/game/traffic"
import { SCENARIO_BY_ID } from "../lib/registry"

describe("traffic", () => {
  it("road capacity strictly increases dirt < street < avenue < highway", () => {
    const caps = ROAD_TYPE_ORDER.map((r) => ROAD_TYPES[r].trafficCapacity)
    for (let i = 1; i < caps.length; i++) expect(caps[i]).toBeGreaterThan(caps[i - 1])
  })
  it("congestion means load strictly greater than capacity", () => {
    expect(isCongested(30, 30)).toBe(false)
    expect(isCongested(30.0001, 30)).toBe(true)
  })
  it("peak load grows with residents and shrinks on a higher-capacity road", () => {
    const sc = SCENARIO_BY_ID.get("traffic.single-route")!
    const peak = (residents: number, road: string) => sc.measure({ residents, road }).peak_load as number
    expect(peak(500, "street")).toBeGreaterThan(peak(100, "street"))
    expect(sc.measure({ residents: 5000, road: "avenue" }).congested_segments).toBeLessThanOrEqual(sc.measure({ residents: 5000, road: "street" }).congested_segments as number)
  })
})

describe("pollution", () => {
  it("reaches exactly the configured dirty area for each polluter", () => {
    const sc = SCENARIO_BY_ID.get("pollution.source-effect")!
    for (const c of sc.cases) {
      const m = sc.measure(c.inputs)
      const d = BUILDING_BY_ID.get(String(c.inputs.building))!
      const dirty = d.dirtyArea ?? { width: Math.max(d.width, d.height) + 4, height: Math.max(d.width, d.height) + 4 }
      // The house's bottom tile row escapes the rectangle once the edge-to-edge
      // gap reaches dirty.height/2 - polluter height/2 (engine centres are in
      // tile units, so a 2-tile footprint centres half a tile past its origin).
      const reach = dirty.height / 2 - d.height / 2
      expect(m.max_gap_with_effect_tiles, JSON.stringify(c.inputs)).toBe(Math.max(-1, Math.ceil(reach) - 1))
    }
  })
  it("every polluter hurts an adjacent house by its pollution points", () => {
    const sc = SCENARIO_BY_ID.get("pollution.source-effect")!
    for (const c of sc.cases) {
      const m = sc.measure(c.inputs)
      expect(m.happiness_loss_adjacent, JSON.stringify(c.inputs)).toBe(m.pollution_points)
    }
  })
})
