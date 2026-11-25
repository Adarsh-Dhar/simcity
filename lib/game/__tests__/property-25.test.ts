import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { COMPLAINT_SETTINGS, COMPLAINT_TYPES, RESIDENTIAL_TIERS, RESIDENTIAL_TIER_ORDER, type ComplaintType } from "../config"
import { reconcileComplaints, visibleComplaints } from "../complaints"
import type { Building } from "../types"

// Feature: simcity-buildit-parity, Property 25: The Engine retains every Complaint regardless of display cap
// **Validates: Requirements 8.9**

const ALL_TYPES = Object.keys(COMPLAINT_TYPES) as ComplaintType[]

function zone(tier: (typeof RESIDENTIAL_TIER_ORDER)[number]): Building {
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
    residents: 10,
    tier,
    complaints: [],
  }
}

const tierArb = fc.constantFrom(...RESIDENTIAL_TIER_ORDER)
// More distinct needs than the display cap.
const needsArb = fc.uniqueArray(fc.constantFrom(...ALL_TYPES), {
  minLength: COMPLAINT_SETTINGS.displayCap + 1,
  maxLength: ALL_TYPES.length,
})
const timeArb = fc.integer({ min: 0, max: 1_000_000 })

describe("Property 25: complaints retained regardless of display cap", () => {
  it("keeps every needed Complaint recorded even when count exceeds the display cap", () => {
    fc.assert(
      fc.property(tierArb, needsArb, timeArb, (tier, needs, at) => {
        const result = reconcileComplaints(zone(tier), needs, at)
        const stored = result.complaints ?? []
        expect(stored.length).toBe(needs.length)
        expect(stored.length).toBeGreaterThan(COMPLAINT_SETTINGS.displayCap)
        expect(new Set(stored.map((c) => c.type))).toEqual(new Set(needs))
        // Rendering is capped but never removes anything from the zone.
        expect(visibleComplaints(result).length).toBe(COMPLAINT_SETTINGS.displayCap)
        expect(result.complaints).toBe(stored)
      }),
      { numRuns: 100 },
    )
  })

  it("re-reconciling an over-cap zone keeps all Complaints and their original timestamps", () => {
    fc.assert(
      fc.property(tierArb, needsArb, timeArb, fc.integer({ min: 1, max: 1_000_000 }), (tier, needs, at, delta) => {
        const first = reconcileComplaints(zone(tier), needs, at)
        const second = reconcileComplaints(first, needs, at + delta)
        expect(second.complaints).toEqual(first.complaints)
        expect(second.complaints?.length).toBe(needs.length)
      }),
      { numRuns: 100 },
    )
  })
})
