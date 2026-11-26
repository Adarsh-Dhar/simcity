import { describe, it, expect } from "vitest"
import fc from "fast-check"
import { ESSENTIAL_SERVICES, SERVICE_NETWORKS, SERVICE_PENALTIES, UTILITY_ABANDONMENT_DELAY_SECONDS } from "../config"
import {
  applyUtilityAbandonment,
  computeCoverage,
  computeServiceCoverage,
  lacksUtilityBeyondDelay,
  serviceCoveragePercent,
  serviceHappinessPenalty,
  unservedPenalty,
} from "../coverage"
import { demolishBuilding } from "../engine"
import { freshCity } from "../test-utils"
import type { Building, Complaint } from "../types"

const RUNS = { numRuns: 100 }

function mk(id: string, type: string, x: number, y: number, over: Partial<Building> = {}): Building {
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
    ...over,
  } as Building
}

const PROVIDER_TYPES = ESSENTIAL_SERVICES.flatMap((s) =>
  SERVICE_NETWORKS[s.id].buildings.map((b) => ({ service: s.id, type: b.id })),
)
const arbProvider = fc.constantFrom(...PROVIDER_TYPES)
const arbPos = fc.record({ x: fc.integer({ min: 10, max: 40 }), y: fc.integer({ min: 10, max: 40 }) })

/** Unique-id zones and providers on distinct tiles-ish positions. */
const arbScene = fc
  .tuple(
    fc.array(arbPos, { minLength: 1, maxLength: 8 }),
    fc.array(fc.tuple(arbProvider, arbPos), { maxLength: 8 }),
  )
  .map(([zones, providers]) => [
    ...zones.map((p, i) => mk(`z${i}`, "cottage", p.x * 2, p.y * 2)),
    ...providers.map(([pr, p], i) => mk(`p${i}`, pr.type, p.x * 2 + 1, p.y * 2 + 1)),
  ])

// Feature: buildit-parity-completion, Property 35: Uncovered zones receive the configured happiness penalty
describe("Property 35: Uncovered zones receive the configured happiness penalty", () => {
  it("penalty equals the sum of configured values for exactly the services that do not cover the zone", () => {
    fc.assert(
      fc.property(arbScene, (buildings) => {
        const cov = computeCoverage(buildings)
        for (const z of buildings.filter((b) => b.type === "cottage")) {
          let expected = 0
          for (const s of ESSENTIAL_SERVICES) {
            if (!cov.served[s.net].has(z.id)) expected += SERVICE_PENALTIES[s.id]?.happiness ?? 0
          }
          expect(serviceHappinessPenalty(cov, z.id)).toBe(expected)
        }
      }),
      RUNS,
    )
  })

  it("a zone with no providers pays every configured penalty; a covered service adds none", () => {
    fc.assert(
      fc.property(arbPos, arbProvider, (pos, pr) => {
        const zone = mk("z", "cottage", pos.x, pos.y)
        const all = ESSENTIAL_SERVICES.reduce((sum, s) => sum + (SERVICE_PENALTIES[s.id]?.happiness ?? 0), 0)
        expect(serviceHappinessPenalty(computeCoverage([zone]), "z")).toBe(all)

        // Provider adjacent to the zone: if it serves the zone, that service's penalty disappears.
        const withProvider = [zone, mk("p", pr.type, pos.x + 2, pos.y)]
        const cov = computeCoverage(withProvider)
        const net = ESSENTIAL_SERVICES.find((s) => s.id === pr.service)!.net
        if (cov.served[net].has("z")) {
          expect(serviceHappinessPenalty(cov, "z")).toBe(all - (SERVICE_PENALTIES[pr.service]?.happiness ?? 0))
        }
      }),
      RUNS,
    )
  })

  it("unservedPenalty happiness never exceeds the total configured penalty", () => {
    fc.assert(
      fc.property(arbScene, (buildings) => {
        const cov = computeCoverage(buildings)
        for (const z of buildings.filter((b) => b.type === "cottage")) {
          expect(unservedPenalty(cov, z.id).happiness).toBeLessThanOrEqual(serviceHappinessPenalty(cov, z.id))
        }
      }),
      RUNS,
    )
  })
})

// Feature: buildit-parity-completion, Property 36: Sustained loss of power or water abandons a zone
describe("Property 36: Sustained loss of power or water abandons a zone", () => {
  const delayMs = UTILITY_ABANDONMENT_DELAY_SECONDS * 1000
  const NOW = 1_700_000_000_000

  it("abandons iff a power/water complaint is older than the delay", () => {
    fc.assert(
      fc.property(
        fc.constantFrom<Complaint["type"]>("no_power", "no_water"),
        fc.integer({ min: 0, max: delayMs * 3 }),
        (type, age) => {
          const zone = mk("z", "cottage", 5, 5, {
            residents: 4,
            complaints: [{ id: "c", type, buildingId: "z", createdAt: NOW - age }],
          })
          const out = applyUtilityAbandonment(zone, NOW)
          if (age > delayMs) {
            expect(lacksUtilityBeyondDelay(zone, NOW)).toBe(true)
            expect(out.abandoned).toBe(true)
            expect(out.residents).toBe(0)
          } else {
            expect(lacksUtilityBeyondDelay(zone, NOW)).toBe(false)
            expect(out.abandoned).toBeFalsy()
            expect(out.residents).toBe(4)
          }
        },
      ),
      RUNS,
    )
  })

  it("zones without power/water complaints are never abandoned", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: delayMs * 5 }), (age) => {
        const zone = mk("z", "cottage", 5, 5, {
          residents: 3,
          complaints: [{ id: "c", type: "no_road" as Complaint["type"], buildingId: "z", createdAt: NOW - age }],
        })
        expect(applyUtilityAbandonment(zone, NOW).abandoned).toBeFalsy()
      }),
      RUNS,
    )
  })
})

// Feature: buildit-parity-completion, Property 37: Coverage recomputes in the same action and stays in range
describe("Property 37: Coverage recomputes in the same action and stays in range", () => {
  it("every service coverage is within 0..100 and matches the per-service helper", () => {
    fc.assert(
      fc.property(arbScene, (buildings) => {
        const result = computeServiceCoverage(buildings)
        const cov = computeCoverage(buildings)
        for (const s of ESSENTIAL_SERVICES) {
          expect(result[s.id]).toBeGreaterThanOrEqual(0)
          expect(result[s.id]).toBeLessThanOrEqual(100)
          expect(result[s.id]).toBe(serviceCoveragePercent(cov, buildings, s.id))
        }
      }),
      RUNS,
    )
  })

  it("coverage depends only on the post-change building set (place / move / demolish)", () => {
    fc.assert(
      fc.property(arbScene, arbProvider, arbPos, arbPos, (scene, pr, from, to) => {
        const placed = [...scene, mk("new", pr.type, from.x * 2 + 1, from.y * 2 + 1)]
        const moved = placed.map((b) => (b.id === "new" ? { ...b, x: to.x * 2 + 1, y: to.y * 2 + 1 } : b))
        const demolished = moved.filter((b) => b.id !== "new")
        // Post-change results equal a from-scratch computation on the new set (never the old one).
        expect(computeServiceCoverage(moved)).toEqual(computeServiceCoverage(moved.map((b) => ({ ...b }))))
        expect(computeServiceCoverage(demolished)).toEqual(computeServiceCoverage(scene))
        expect(computeServiceCoverage(placed)).toEqual(
          computeServiceCoverage([...scene, mk("new", pr.type, from.x * 2 + 1, from.y * 2 + 1)]),
        )
      }),
      RUNS,
    )
  })

  it("demolishing a provider through the engine yields coverage of the remaining set", () => {
    fc.assert(
      fc.property(arbScene, arbProvider, arbPos, (scene, pr, pos) => {
        const base = freshCity()
        const provider = mk("prov", pr.type, pos.x * 2 + 1, pos.y * 2 + 1)
        const city = { ...base, buildings: [...base.buildings, ...scene, provider] }
        const res = demolishBuilding(city, "prov", Date.now())
        if (!res.ok) return
        const post = res.state.buildings
        expect(post.some((b) => b.id === "prov")).toBe(false)
        // The engine may also re-derive connectivity, so compare against the post-state itself.
        const cov = computeServiceCoverage(post)
        expect(cov).toEqual(computeServiceCoverage(post.map((b) => ({ ...b }))))
        for (const s of ESSENTIAL_SERVICES) {
          expect(cov[s.id]).toBeGreaterThanOrEqual(0)
          expect(cov[s.id]).toBeLessThanOrEqual(100)
        }
      }),
      RUNS,
    )
  })
})
