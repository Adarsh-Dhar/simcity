// Feature: simcity-buildit-parity, Property 15: Service network capacity allocation is deterministic, distance-ordered, and capacity-respecting
// **Validates: Requirements 6.3, 6.4, 6.5**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { computeCoverage, zoneNetDemand } from "../coverage"
import { defFor } from "../engine"
import type { Building } from "../types"

const PROVIDER_TYPES = ["sewage_outlet", "sewage_plant"] as const

function make(id: string, type: string, x: number, y: number): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] } as Building
}

const arbPos = fc.record({ x: fc.integer({ min: 0, max: 40 }), y: fc.integer({ min: 0, max: 40 }) })

const arbScenario = (maxProviders: number) =>
  fc.record({
    providers: fc.array(fc.record({ type: fc.constantFrom(...PROVIDER_TYPES), pos: arbPos }), { minLength: 1, maxLength: maxProviders }),
    zones: fc.array(arbPos, { minLength: 0, maxLength: 15 }),
  }).map(({ providers, zones }) => [
    ...providers.map((p, i) => make(`p${i}`, p.type, p.pos.x, p.pos.y)),
    ...zones.map((z, i) => make(`z${String(i).padStart(2, "0")}`, "cottage", z.x, z.y)),
  ])

const snapshot = (buildings: Building[]) => {
  const cov = computeCoverage(buildings)
  return {
    served: [...cov.served.sewage].sort(),
    unserved: [...cov.unserved.sewage].sort(),
    load: Object.entries(cov.load).sort(([a], [b]) => (a < b ? -1 : 1)),
  }
}

describe("Property 15: Service network capacity allocation is deterministic, distance-ordered, and capacity-respecting", () => {
  it("is deterministic regardless of input order", () => {
    fc.assert(
      fc.property(arbScenario(3), fc.integer(), (buildings, seed) => {
        const rotated = buildings.length ? [...buildings.slice(seed % buildings.length), ...buildings.slice(0, seed % buildings.length)] : buildings
        const a = snapshot(buildings)
        expect(snapshot(rotated)).toEqual(a)
        expect(snapshot(buildings)).toEqual(a)
      }),
      { numRuns: 100 },
    )
  })

  it("never loads a provider beyond capacity, and used equals the demand it handed out", () => {
    fc.assert(
      fc.property(arbScenario(3), (buildings) => {
        const cov = computeCoverage(buildings)
        let usedTotal = 0
        for (const [id, l] of Object.entries(cov.load)) {
          if (l.kind !== "sewage") continue
          expect(l.used).toBeLessThanOrEqual(l.capacity)
          expect(id.startsWith("p")).toBe(true)
          usedTotal += l.used
        }
        let servedDemand = 0
        for (const b of buildings) {
          if (b.type === "cottage" && cov.served.sewage.has(b.id)) servedDemand += zoneNetDemand(b, defFor(b)!, "sewage")
        }
        expect(servedDemand).toBe(usedTotal)
        // every zone is either served or unserved, never both
        for (const b of buildings.filter((x) => x.type === "cottage")) {
          expect(cov.served.sewage.has(b.id)).toBe(!cov.unserved.sewage.includes(b.id))
        }
      }),
      { numRuns: 100 },
    )
  })

  it("single provider serves nearest-first; a zone is skipped only when it no longer fits", () => {
    fc.assert(
      fc.property(arbScenario(1), (buildings) => {
        const cov = computeCoverage(buildings)
        const provider = buildings[0]
        const pdef = defFor(provider)!
        const cap = pdef.service!.capacity!
        const range = pdef.service!.radius
        const c = (b: Building) => {
          const d = defFor(b)!
          return { x: b.x + (d.width - 1) / 2, y: b.y + (d.height - 1) / 2 }
        }
        const pc = c(provider)
        const zones = buildings.slice(1).map((b) => {
          const d = defFor(b)!
          const dx = Math.max(b.x - pc.x, 0, pc.x - (b.x + d.width - 1))
          const dy = Math.max(b.y - pc.y, 0, pc.y - (b.y + d.height - 1))
          const zc = c(b)
          return { b, inRange: Math.hypot(dx, dy) <= range, dist: Math.hypot(zc.x - pc.x, zc.y - pc.y), demand: zoneNetDemand(b, d, "sewage") }
        })
        for (const z of zones) if (!z.inRange) expect(cov.served.sewage.has(z.b.id)).toBe(false)
        const order = zones.filter((z) => z.inRange).sort((a, b) => a.dist - b.dist || (a.b.id < b.b.id ? -1 : 1))
        let used = 0
        for (const z of order) {
          const fits = used + z.demand <= cap
          expect(cov.served.sewage.has(z.b.id)).toBe(fits)
          if (fits) used += z.demand
        }
        expect(cov.load[provider.id].used).toBe(used)
      }),
      { numRuns: 100 },
    )
  })
})
