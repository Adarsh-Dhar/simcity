// Feature: mayors-network-online, Property 15: Regions never exceed their city cap
// **Validates: Requirements 19.8**
import { describe, it, expect } from "vitest"
import fc from "fast-check"
import { MARKET } from "../config"
import { REGION_CHANGE_COOLDOWN_MS, applyRegionChange, assignNewCity, checkRegionChange, type RegionCount } from "../regions"

type Op = { kind: "register" } | { kind: "change"; city: number; region: number; advance: number }

const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.constant<Op>({ kind: "register" }),
  fc.record({
    kind: fc.constant("change" as const),
    city: fc.nat(1000),
    region: fc.nat(1000),
    advance: fc.oneof(fc.integer({ min: 0, max: 1000 }), fc.integer({ min: 0, max: REGION_CHANGE_COOLDOWN_MS * 2 })),
  }),
)

interface Sim {
  regions: RegionCount[]
  cities: { regionId: string; lastChangedAt: number | null }[]
  now: number
  nextId: number
}

function run(ops: Op[], max: number, seed: RegionCount[] = []): Sim {
  const sim: Sim = { regions: seed, cities: [], now: REGION_CHANGE_COOLDOWN_MS * 3, nextId: seed.length }
  for (const op of ops) {
    if (op.kind === "register") {
      const res = assignNewCity(sim.regions, () => `r${sim.nextId++}`, max)
      sim.regions = res.regions
      sim.cities.push({ regionId: res.regionId, lastChangedAt: null })
    } else {
      sim.now += op.advance
      if (sim.cities.length === 0 || sim.regions.length === 0) continue
      const city = sim.cities[op.city % sim.cities.length]
      const target = sim.regions[op.region % sim.regions.length]
      const check = checkRegionChange({ currentRegionId: city.regionId, target, lastChangedAt: city.lastChangedAt, now: sim.now, max })
      if (check.ok) {
        sim.regions = applyRegionChange(sim.regions, city.regionId, target.id)
        city.regionId = target.id
        city.lastChangedAt = sim.now
      }
    }
    for (const r of sim.regions) expect(r.cityCount).toBeLessThanOrEqual(max)
  }
  return sim
}

describe("Property 15: Regions never exceed their city cap", () => {
  it("holds for small caps where Regions fill up quickly", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 5 }), fc.array(opArb, { maxLength: 80 }), (max, ops) => {
        const sim = run(ops, max)
        // Counts match the actual city assignments.
        for (const r of sim.regions) expect(sim.cities.filter((c) => c.regionId === r.id).length).toBe(r.cityCount)
      }),
      { numRuns: 200 },
    )
  })

  it("holds for MARKET.regionMaxCities starting from near-full Regions", () => {
    const max = MARKET.regionMaxCities
    const seedArb = fc
      .array(fc.integer({ min: Math.max(0, max - 3), max }), { minLength: 1, maxLength: 4 })
      .map((counts) => counts.map((cityCount, i) => ({ id: `s${i}`, cityCount })))
    fc.assert(
      fc.property(seedArb, fc.array(opArb, { maxLength: 30 }), (seed, ops) => {
        run(ops, max, seed)
      }),
      { numRuns: 200 },
    )
  })
})
