// Feature: buildit-parity-gap-closure, Property 31: Service grouping does not change coverage
// **Validates: Requirements 11.6**

import { describe, it, expect } from "vitest"
import fc from "fast-check"
import { ESSENTIAL_SERVICES, SERVICE_NETWORKS, type EssentialServiceGroup, type NetKind } from "../config"
import { computeCoverage, computeServiceCoverage, serviceCoveragePercent } from "../coverage"
import type { Building } from "../types"

function mk(id: string, type: string, x: number, y: number): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] } as Building
}

/** Reference service -> net map that knows nothing about `group`. */
const REFERENCE_NET: Record<string, NetKind> = {
  power: "power",
  water: "water",
  sewage: "sewage",
  garbage: "garbage",
  fire: "fire",
  police: "police",
  health: "clinic",
  education: "school",
}

const PROVIDER_TYPES = ESSENTIAL_SERVICES.flatMap((s) => SERVICE_NETWORKS[s.id].buildings.map((b) => b.id))
const arbPos = fc.record({ x: fc.integer({ min: 10, max: 40 }), y: fc.integer({ min: 10, max: 40 }) })
const arbScene = fc
  .tuple(
    fc.array(arbPos, { minLength: 1, maxLength: 8 }),
    fc.array(fc.tuple(fc.constantFrom(...PROVIDER_TYPES), arbPos), { maxLength: 10 }),
  )
  .map(([zones, providers]) => [
    ...zones.map((p, i) => mk(`z${i}`, "cottage", p.x * 2, p.y * 2)),
    ...providers.map(([type, p], i) => mk(`p${i}`, type, p.x * 2 + 1, p.y * 2 + 1)),
  ])
const GROUPS: EssentialServiceGroup[] = ["basic", "emergency", "specialization"]
const arbGroups = fc.array(fc.constantFrom(...GROUPS), { minLength: ESSENTIAL_SERVICES.length, maxLength: ESSENTIAL_SERVICES.length })

function snapshot(buildings: Building[]) {
  const cov = computeCoverage(buildings)
  return {
    served: Object.fromEntries(Object.entries(cov.served).map(([k, v]) => [k, [...v].sort()])),
    unserved: cov.unserved,
    load: cov.load,
    percent: computeServiceCoverage(buildings),
  }
}

describe("Property 31: Service grouping does not change coverage", () => {
  it("coverage and serviceCoveragePercent are independent of each service's group", () => {
    fc.assert(
      fc.property(arbScene, arbGroups, (buildings, groups) => {
        const before = snapshot(buildings)

        // Reference ignoring `group`: derive percent from the coverage and the id -> net map.
        const cov = computeCoverage(buildings)
        const reference: Record<string, number> = {}
        const zones = buildings.filter((b) => b.type === "cottage")
        for (const id of Object.keys(REFERENCE_NET)) {
          const covered = zones.filter((z) => cov.served[REFERENCE_NET[id]].has(z.id)).length
          reference[id] = (covered / zones.length) * 100
        }
        for (const s of ESSENTIAL_SERVICES) {
          expect(serviceCoveragePercent(cov, buildings, s.id)).toBeCloseTo(reference[s.id], 9)
        }

        // Reassign every group, recompute, and restore.
        const entries = ESSENTIAL_SERVICES as unknown as { group: EssentialServiceGroup }[]
        const original = entries.map((e) => e.group)
        try {
          entries.forEach((e, i) => { e.group = groups[i] })
          expect(snapshot(buildings)).toEqual(before)
        } finally {
          entries.forEach((e, i) => { e.group = original[i] })
        }
      }),
      { numRuns: 100 },
    )
  })
})
