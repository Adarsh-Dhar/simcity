import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { HOUR_MS } from "../config"
import { residentialDefinition, residentialMaxPopulation } from "../residential.catalogue"
import { createInitialCity, settle } from "../engine"
import type { Building, CityState } from "../types"

// Feature: simcity-buildit-parity, Property 6: Residential tax accrual is proportional and associative over settle windows
// **Validates: Requirements 2.10, 18.3**

const T0 = Date.UTC(2026, 0, 1)

function cityWithZone(tier: string, residents: number, abandoned: boolean, at: number): CityState {
  // Left unconnected so legacy housing income from `simulate` stays out of the
  // accrual; residential zone tax does not depend on connectivity.
  const zone: Building = {
    id: "zone-1",
    type: "residential_zone",
    x: 0,
    y: 0,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: false,
    jobs: [],
    residents,
    tier: "residential_zone",
    ...(abandoned ? { abandoned: true } : {}),
  }
  return { ...createInitialCity("p6", at), buildings: [zone], pendingTaxes: 0, taxCarry: 0, lastSettledAt: at }
}

const tierArb = fc.constant("residential_zone")
const residentsArb = fc.integer({ min: 0, max: 60 })
// Windows stay below the 24h settle/pending caps so neither clamps the result.
const windowMsArb = fc.integer({ min: 1, max: 10 * HOUR_MS })

const total = (c: CityState) => c.pendingTaxes + (c.taxCarry ?? 0)

describe("Property 6: residential tax accrual", () => {
  it("accrues floor(taxPerResident * residents * tierMultiplier * hours) over a window", () => {
    fc.assert(
      fc.property(tierArb, residentsArb, windowMsArb, (tier, residents, windowMs) => {
        const city = cityWithZone(tier, residents, false, T0)
        const { state } = settle(city, T0 + windowMs)
        const def = residentialDefinition("residential_zone")!
        const expected = Math.floor(def.taxPerResidentPerHour * residents * def.taxMultiplier * (windowMs / HOUR_MS))
        expect(state.pendingTaxes).toBe(expected)
      }),
      { numRuns: 100 },
    )
  })

  it("accrues nothing for abandoned zones", () => {
    fc.assert(
      fc.property(tierArb, residentsArb, windowMsArb, (tier, residents, windowMs) => {
        const { state } = settle(cityWithZone(tier, residents, true, T0), T0 + windowMs)
        expect(state.pendingTaxes).toBe(0)
      }),
      { numRuns: 100 },
    )
  })

  it("settling directly to t3 equals settling to t2 then t3", () => {
    fc.assert(
      fc.property(tierArb, residentsArb, windowMsArb, windowMsArb, (tier, residents, d1, d2) => {
        const t2 = T0 + d1
        const t3 = t2 + d2
        const city = cityWithZone(tier, residents, false, T0)
        const direct = settle(city, t3).state
        const stepped = settle(settle(city, t2).state, t3).state
        expect(Math.abs(total(direct) - total(stepped))).toBeLessThan(1e-6)
        expect(Math.abs(direct.pendingTaxes - stepped.pendingTaxes)).toBeLessThanOrEqual(1)
      }),
      { numRuns: 100 },
    )
  })

  it("example: 8 low-tier residents for 2 hours yield 16 Simoleons", () => {
    const { state } = settle(cityWithZone("residential_zone", 8, false, T0), T0 + 2 * HOUR_MS)
    expect(state.pendingTaxes).toBe(Math.floor(residentialDefinition("residential_zone")!.taxPerResidentPerHour * 8 * residentialDefinition("residential_zone")!.taxMultiplier * 2))
  })
})
