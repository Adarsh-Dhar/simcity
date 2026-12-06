import { describe, expect, it } from "vitest"
import { BUILDING_BY_ID, SERVICE_NETWORKS, type NetKind, type ServiceNetworkId } from "@/lib/game/config"
import { computeCoverage } from "@/lib/game/coverage"
import { mk, zone } from "../lib/fixtures"
import { NETWORK_FEATURES, rig } from "../scenarios/services.scenarios"
import { SCENARIO_BY_ID } from "../lib/registry"

// Layer 1: the app is internally consistent. These do NOT say the numbers match SimCity BuildIt.
//
// EA Services 2.0 delivery models under test:
// - capacity nets (power, water, sewage, garbage): provider capacity pools per
//   connected road component; distance does not matter.
// - area nets (fire, police, health): a coverageWidth x coverageHeight
//   rectangle centred on the provider footprint, optionally capacity-capped.
// - range nets (education/school, transport): nearest provider within range.

const CAPACITY_NETS = new Set<NetKind>(["power", "water", "sewage", "garbage"])
const AREA_NETS = new Set<NetKind>(["fire", "police", "clinic"])

/** spec coverage rectangle for an area-net building (falls back to radius*2 like coverage.ts). */
function areaRect(network: ServiceNetworkId, id: string, x: number, y: number) {
  const spec = SERVICE_NETWORKS[network].buildings.find((b) => b.id === id)!
  const def = BUILDING_BY_ID.get(id)!
  const covW = spec.coverageWidth ?? (spec.range > 0 ? spec.range * 2 : 0)
  const covH = spec.coverageHeight ?? covW
  const cx = x + (def.width - 1) / 2
  const cy = y + (def.height - 1) / 2
  return { x0: cx - covW / 2, y0: cy - covH / 2, x1: cx + covW / 2, y1: cy + covH / 2 }
}

/** True when any tile of a 2x2 zone at (x, y) intersects the rectangle (mirrors coverage.ts). */
function zoneInRect(r: { x0: number; y0: number; x1: number; y1: number }, x: number, y: number): boolean {
  for (const tx of [x, x + 1]) for (const ty of [y, y + 1]) {
    if (tx + 1 > r.x0 && tx < r.x1 && ty + 1 > r.y0 && ty < r.y1) return true
  }
  return false
}

/** Even-grid zone tops inside the rectangle, nearest the provider centre first. */
function gridInside(r: { x0: number; y0: number; x1: number; y1: number }, cx: number, cy: number, limit: number) {
  const out: { x: number; y: number; d: number }[] = []
  for (let x = Math.floor(r.x0) - 2; x <= Math.ceil(r.x1); x += 2) {
    for (let y = Math.floor(r.y0) - 2; y <= Math.ceil(r.y1); y += 2) {
      if (zoneInRect(r, x, y)) out.push({ x, y, d: Math.hypot(x + 0.5 - cx, y + 0.5 - cy) })
    }
  }
  return out.sort((a, b) => a.d - b.d || a.x - b.x || a.y - b.y).slice(0, limit)
}

describe.each(NETWORK_FEATURES)("$feature provider behaviour", ({ network, net, feature }) => {
  const sc = SCENARIO_BY_ID.get(`service.${feature}.provider`)
  for (const b of SERVICE_NETWORKS[network].buildings) {
    if (CAPACITY_NETS.has(net)) {
      const capacity = b.capacity
      it(`${b.id}: pools capacity per road component regardless of distance`, () => {
        const zones = [zone("near", 62, 60), zone("mid", 80, 60), zone("far", 110, 60)]
        const cov = computeCoverage([...rig(b.id), ...zones])
        for (const z of zones) expect(cov.served[net].has(z.id), z.id).toBe(true)
      })
      it(`${b.id}: serves up to pooled capacity, then leaves the rest unserved`, () => {
        const n = capacity + 1
        const zones = Array.from({ length: n }, (_, i) =>
          zone(`z${String(i).padStart(3, "0")}`, 54 + 2 * (i % 10), 54 + 2 * Math.floor(i / 10)),
        )
        const cov = computeCoverage([...rig(b.id), ...zones])
        expect(cov.served[net].size).toBe(capacity)
        expect(cov.unserved[net].length).toBe(1)
      })
      it(`${b.id}: does not serve a zone on a disconnected road component`, () => {
        // Two separate street clusters; the provider and near zone share one,
        // the far zone sits on the other.
        const buildings = [
          mk("prov", b.id, 60, 58),
          mk("rA1", "street", 58, 58), mk("rA2", "street", 58, 60),
          mk("rB", "street", 68, 58),
          zone("zoneNear", 60, 60), zone("zoneFar", 70, 58),
        ]
        const cov = computeCoverage(buildings)
        expect(cov.served[net].has("zoneNear")).toBe(true)
        expect(cov.served[net].has("zoneFar")).toBe(false)
      })
    } else if (AREA_NETS.has(net)) {
      const capacity = b.capacity // 0 = uncapped
      it(`${b.id}: covers zones inside its rectangle and no farther`, () => {
        const r = areaRect(network, b.id, 60, 60)
        const inside = gridInside(r, 60.5, 60.5, 1)[0]
        const outsideY = Math.floor(r.y1) + 2
        const cov = computeCoverage([mk("prov", b.id, 60, 60), zone("in", inside.x, inside.y), zone("out", inside.x, outsideY)])
        expect(cov.served[net].has("in")).toBe(true)
        expect(cov.served[net].has("out")).toBe(false)
      })
      it(`${b.id}: serves every zone in the rectangle up to capacity`, () => {
        const r = areaRect(network, b.id, 60, 60)
        const spots = gridInside(r, 60.5, 60.5, 400)
        const zones = spots.map((s, i) => zone(`z${String(i).padStart(3, "0")}`, s.x, s.y))
        const cov = computeCoverage([mk("prov", b.id, 60, 60), ...zones])
        const expected = capacity > 0 ? Math.min(capacity, zones.length) : zones.length
        expect(cov.served[net].size).toBe(expected)
        expect(cov.unserved[net].length).toBe(zones.length - expected)
      })
    } else {
      // Range nets (school, transport) keep the distance model.
      it(`${b.id}: never serves more homes than its capacity, and serves up to capacity when enough homes are in range`, () => {
        const m = sc!.measure({ building: b.id })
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
  }
})

describe("capacity is shared first-come by distance, deterministically", () => {
  it("one extra home beyond capacity is left unserved, and repeated runs agree", () => {
    const spec = SERVICE_NETWORKS.fire.buildings.find((b) => b.id === "fire_station")!
    const r = areaRect("fire", "fire_station", 60, 60)
    // Dense 1-tile grid: the Services 2.0 level-1 capacity (100) needs 101
    // zones, more than the 2-tile grid can fit inside the coverage rectangle.
    const spots: { x: number; y: number; d: number }[] = []
    for (let x = Math.floor(r.x0) - 1; x <= Math.ceil(r.x1); x++) {
      for (let y = Math.floor(r.y0) - 1; y <= Math.ceil(r.y1); y++) {
        if (zoneInRect(r, x, y)) spots.push({ x, y, d: Math.hypot(x + 0.5 - 60, y + 0.5 - 60) })
      }
    }
    spots.sort((a, b) => a.d - b.d || a.x - b.x || a.y - b.y)
    const zs = spots.slice(0, spec.capacity! + 1)
    expect(zs.length).toBe(spec.capacity! + 1)
    const zones = zs.map((s, i) => zone(`z${String(i).padStart(3, "0")}`, s.x, s.y))
    const run = () => computeCoverage([mk("provider", "fire_station", 60, 60), ...zones]).served.fire.size
    expect(zones.length).toBe(spec.capacity! + 1)
    expect(run()).toBe(spec.capacity)
    expect(run()).toBe(spec.capacity)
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
