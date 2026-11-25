import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { type ComplaintType, COMPLAINT_SETTINGS, COMPLAINT_TYPES, RESIDENTIAL_TIERS, RESIDENTIAL_TIER_ORDER } from "../config"
import { happyMultiplier } from "../complaints"
import type { Building, Complaint } from "../types"

// Feature: simcity-buildit-parity, Property 24: Zero-complaint zones receive the happy-resident tax bonus
// **Validates: Requirements 8.8**

function zone(tier: (typeof RESIDENTIAL_TIER_ORDER)[number], residents: number, complaints: Complaint[], abandoned = false): Building {
  return {
    id: "zone-1",
    type: RESIDENTIAL_TIERS[tier].buildingId,
    x: 0,
    y: 0,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: true,
    jobs: [],
    residents,
    tier,
    complaints,
    ...(abandoned ? { abandoned: true } : {}),
  }
}

const tierArb = fc.constantFrom(...RESIDENTIAL_TIER_ORDER)
const residentsArb = fc.integer({ min: 0, max: 60 })
const complaintsArb = fc
  .uniqueArray(fc.constantFrom(...(Object.keys(COMPLAINT_TYPES) as ComplaintType[])), { minLength: 1, maxLength: 5 })
  .map((types): Complaint[] => types.map((type) => ({ id: `zone-1:${type}:0`, type, buildingId: "zone-1", createdAt: 0 })))

describe("Property 24: happy-resident tax bonus", () => {
  it("applies the configured multiplier to complete, non-abandoned zones with zero complaints", () => {
    fc.assert(
      fc.property(tierArb, residentsArb, (tier, residents) => {
        expect(happyMultiplier(zone(tier, residents, []))).toBe(COMPLAINT_SETTINGS.happyResidentTaxMultiplier)
      }),
      { numRuns: 100 },
    )
  })

  it("does not apply the multiplier when the zone has one or more complaints", () => {
    fc.assert(
      fc.property(tierArb, residentsArb, complaintsArb, (tier, residents, complaints) => {
        expect(happyMultiplier(zone(tier, residents, complaints))).toBe(1)
      }),
      { numRuns: 100 },
    )
  })

  it("does not apply the multiplier to abandoned zones", () => {
    fc.assert(
      fc.property(tierArb, (tier) => {
        expect(happyMultiplier(zone(tier, 0, [], true))).toBe(1)
      }),
      { numRuns: 100 },
    )
  })
})
