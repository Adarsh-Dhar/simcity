// Feature: simcity-buildit-parity, Property 30: High-traffic complaints track congestion state
// **Validates: Requirements 10.5, 10.6**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { ROAD_TYPES } from "../config"
import { residentialMaxPopulation } from "../residential.catalogue"
import { evaluateNeeds, reconcileComplaints } from "../complaints"
import type { Coverage } from "../coverage"
import { defFor, footprintTiles } from "../engine"
import type { Building, TrafficState } from "../types"

const KINDS = ["power", "water", "sewage", "garbage", "fire", "police", "clinic", "school"] as const

function fullCoverage(id: string): Coverage {
  const served: Record<string, Set<string>> = {}
  const unserved: Record<string, string[]> = {}
  for (const k of KINDS) {
    served[k] = new Set([id])
    unserved[k] = []
  }
  return { served, unserved, load: {} } as unknown as Coverage
}

function road(id: string, x: number, y: number): Building {
  return { id, type: ROAD_TYPES.dirt.buildingId, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] }
}

function makeZone(): Building {
  return {
    id: "z",
    type: "residential_zone",
    x: 20,
    y: 20,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: true,
    jobs: [],
    residents: residentialMaxPopulation("residential_zone"),
    tier: "residential_zone",
  }
}

function traffic(flags: Record<string, boolean>): TrafficState {
  return { load: {}, congested: flags }
}

describe("Property 30: High-traffic complaints track congestion state", () => {
  const zone = makeZone()
  const def = defFor(zone)!
  const tiles = footprintTiles(def, zone.x, zone.y, zone.rotation)
  const minX = Math.min(...tiles.map((t) => t.x))
  const maxX = Math.max(...tiles.map((t) => t.x))
  const buildings: Building[] = [
    zone,
    road("rA", minX - 2, zone.y), // edge-adjacent west
    road("rB", maxX + 1, zone.y), // edge-adjacent east
    road("rFar", zone.x + 15, zone.y + 15), // not adjacent
  ]
  const cov = fullCoverage(zone.id)
  const flagsArb = fc.record({ rA: fc.boolean(), rB: fc.boolean(), rFar: fc.boolean() })

  it("creates, keeps, and clears high_traffic complaints as adjacent segments congest and clear", () => {
    fc.assert(
      fc.property(flagsArb, flagsArb, fc.integer({ min: 1, max: 1_000_000 }), fc.integer({ min: 1, max: 1_000_000 }), (f1, f2, t1, dt) => {
        const at1 = t1
        const at2 = t1 + dt
        const hasTraffic = (b: Building) => (b.complaints ?? []).filter((c) => c.type === "high_traffic")

        const needs1 = evaluateNeeds(zone, cov, traffic(f1), buildings)
        expect(needs1.includes("high_traffic")).toBe(f1.rA || f1.rB)
        const z1 = reconcileComplaints(zone, needs1, at1)
        expect(hasTraffic(z1).length).toBe(f1.rA || f1.rB ? 1 : 0)

        const needs2 = evaluateNeeds(z1, cov, traffic(f2), buildings)
        expect(needs2.includes("high_traffic")).toBe(f2.rA || f2.rB)
        const z2 = reconcileComplaints(z1, needs2, at2)
        const ht2 = hasTraffic(z2)
        expect(ht2.length).toBe(f2.rA || f2.rB ? 1 : 0)

        // Still congested by another adjacent segment: the original complaint persists.
        if ((f1.rA || f1.rB) && (f2.rA || f2.rB)) expect(ht2[0].createdAt).toBe(at1)
        // Newly congested: created at the second settle time.
        if (!(f1.rA || f1.rB) && (f2.rA || f2.rB)) expect(ht2[0].createdAt).toBe(at2)
      }),
      { numRuns: 100 },
    )
  })

  it("never raises high_traffic for an incomplete or unconnected zone", () => {
    const all = traffic({ rA: true, rB: true })
    expect(evaluateNeeds({ ...zone, connected: false }, cov, all, buildings)).not.toContain("high_traffic")
    expect(evaluateNeeds({ ...zone, status: "under_construction" }, cov, all, buildings)).not.toContain("high_traffic")
  })
})
