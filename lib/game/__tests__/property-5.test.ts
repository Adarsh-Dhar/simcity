import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { RESIDENTIAL_TIERS, RESIDENTIAL_TIER_ORDER } from "../config"
import { createInitialCity, requestResidentialUpgrade, zoneTaxPerHour } from "../engine"
import type { Building, CityState } from "../types"

// Feature: simcity-buildit-parity, Property 5: Residential upgrade gating and continuity
// **Validates: Requirements 2.8, 2.9**

const T0 = Date.UTC(2026, 0, 1)
const LAST = RESIDENTIAL_TIER_ORDER.length - 1

function cityWithZone(tierIndex: number, residents: number, level: number): CityState {
  const tier = RESIDENTIAL_TIER_ORDER[tierIndex]
  const zone: Building = {
    id: "zone-1",
    type: RESIDENTIAL_TIERS[tier].buildingId,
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
    tier,
  }
  return { ...createInitialCity("p5", T0), buildings: [zone], level }
}

const residentsArb = fc.integer({ min: 0, max: 60 })
const levelArb = fc.integer({ min: 1, max: 40 })

describe("Property 5: residential upgrade gating and continuity", () => {
  it("creates a next-tier plan and keeps capacity, tier and tax when the level is sufficient", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: LAST - 1 }), residentsArb, levelArb, (idx, residents, extra) => {
        const next = RESIDENTIAL_TIERS[RESIDENTIAL_TIER_ORDER[idx + 1]]
        const city = cityWithZone(idx, residents, next.unlockLevel + (extra % 5))
        const before = city.buildings[0]
        const result = requestResidentialUpgrade(city, before.id, T0)
        expect(result.ok).toBe(true)
        if (!result.ok) return
        const after = result.state.buildings[0]
        expect(after.plan?.tier).toBe(next.id)
        expect(after.plan?.stage).toBe(1)
        expect(after.plan?.stages.length).toBe(next.stages.length)
        expect(after.residents).toBe(before.residents)
        expect(after.tier).toBe(before.tier)
        expect(after.status).toBe("active")
        expect(zoneTaxPerHour(after)).toBe(zoneTaxPerHour(before))
      }),
      { numRuns: 100 },
    )
  })

  it("rejects with invalid_state at the maximum tier and leaves the City unchanged", () => {
    fc.assert(
      fc.property(residentsArb, levelArb, (residents, level) => {
        const city = cityWithZone(LAST, residents, level)
        const result = requestResidentialUpgrade(city, "zone-1", T0)
        expect(result.ok).toBe(false)
        if (result.ok) return
        expect(result.error.code).toBe("invalid_state")
        expect(city).toEqual(cityWithZone(LAST, residents, level))
      }),
      { numRuns: 100 },
    )
  })

  it("rejects with locked below the next tier's unlock level and leaves the City unchanged", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: LAST - 1 }), residentsArb, fc.nat(100), (idx, residents, r) => {
        const unlock = RESIDENTIAL_TIERS[RESIDENTIAL_TIER_ORDER[idx + 1]].unlockLevel
        const level = 1 + (r % Math.max(1, unlock - 1)) // 1..unlock-1
        const city = cityWithZone(idx, residents, level)
        const snapshot = structuredClone(city)
        const result = requestResidentialUpgrade(city, "zone-1", T0)
        expect(result.ok).toBe(false)
        if (result.ok) return
        expect(result.error.code).toBe("locked")
        expect(city).toEqual(snapshot)
      }),
      { numRuns: 100 },
    )
  })
})
