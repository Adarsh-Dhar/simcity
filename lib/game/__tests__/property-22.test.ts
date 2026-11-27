// Feature: simcity-buildit-parity, Property 22: Transportation traffic reduction is bounded below by zero
// **Validates: Requirements 7.11**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { BUILDINGS, SPECIALIZATIONS, TRAFFIC } from "../config"
import { trafficReductionMultiplier } from "../specializations"
import { computeTraffic } from "../traffic"
import type { Building } from "../types"

const TRANSPORT_DEFS = SPECIALIZATIONS.transportation.buildings.filter((d) => (d.trafficReduction ?? 0) > 0)
const UNLOCK = SPECIALIZATIONS.transportation.unlockPopulation
const arbDef = fc.constantFrom(...TRANSPORT_DEFS)
const arbOffset = fc.integer({ min: 0, max: 4 }) // always well inside every radius
const arbPopulation = fc.integer({ min: UNLOCK, max: 20000 })

function mk(id: string, type: string, x: number, y: number): Building {
  return { id, type, x, y, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] }
}

const SHOP = BUILDINGS.find((b) => b.category === "commercial")!.id
const arbSpecs = fc.array(fc.tuple(arbDef, arbOffset, arbOffset), { minLength: 1, maxLength: 8 })

function build(specs: [(typeof TRANSPORT_DEFS)[number], number, number][]) {
  const road = mk("road", "street", 20, 20)
  const buildings = specs.map(([d, dx, dy], i) => mk(`s${i}`, d.id, 20 + dx, 20 + dy))
  return { road, buildings: [road, ...buildings] }
}

describe("Property 22: Transportation traffic reduction is bounded below by zero", () => {
  it("multiplier equals max(0, 1 - sum of reductions) and is never negative", () => {
    fc.assert(
      fc.property(arbSpecs, arbPopulation, (specs, population) => {
        const { road, buildings } = build(specs)
        const sum = specs.reduce((s, [d]) => s + (d.trafficReduction ?? 0), 0)
        const m = trafficReductionMultiplier(road, buildings, population)
        expect(m).toBeGreaterThanOrEqual(0)
        expect(m).toBeLessThanOrEqual(1)
        expect(m).toBeCloseTo(Math.max(0, 1 - sum), 10)
      }),
      { numRuns: 200 },
    )
  })

  it("computeTraffic load is reduced by the multiplier and never falls below zero", () => {
    fc.assert(
      fc.property(arbSpecs, arbPopulation, (specs, population) => {
        const { road, buildings: base } = build(specs)
        // M10: load is routed, so one home and one shop touch the single road.
        const buildings = [...base, mk("home", "cottage", 18, 20), mk("shop", SHOP, 22, 20)]
        const sum = specs.reduce((s, [d]) => s + (d.trafficReduction ?? 0), 0)
        const baseline = population * TRAFFIC.loadPerResident + TRAFFIC.loadPerCommercialActivity
        const load = computeTraffic(buildings, population).load[road.id]
        expect(load).toBeGreaterThanOrEqual(0)
        expect(load).toBeCloseTo(baseline * Math.max(0, 1 - sum), 6)
      }),
      { numRuns: 200 },
    )
  })

  it("applies no reduction below the Transportation unlock population or outside the radius", () => {
    fc.assert(
      fc.property(arbSpecs, fc.integer({ min: 0, max: UNLOCK - 1 }), (specs, population) => {
        const { road, buildings } = build(specs)
        expect(trafficReductionMultiplier(road, buildings, population)).toBe(1)
      }),
      { numRuns: 100 },
    )
    fc.assert(
      fc.property(arbDef, arbPopulation, (def, population) => {
        const road = mk("road", "street", 0, 0)
        const far = mk("far", def.id, 0 + def.radius + 10, 0)
        expect(trafficReductionMultiplier(road, [road, far], population)).toBe(1)
      }),
      { numRuns: 100 },
    )
  })
})
