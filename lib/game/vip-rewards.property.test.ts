import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { VIP_MONTHLY_TIERS, VIP_PURCHASE_POINTS } from "./vip.catalogue"
import { addEligiblePurchasePoints, claimVipTier, eligiblePurchasePoints } from "./vip"

// Feature: buildit-mechanics-parity-rebuild, Property 2: Rewards and credits are granted exactly once
// **Validates: Requirements 14.1, 14.2, 14.6, 14.7**
const NOW = Date.UTC(2026, 5, 10, 12)
const eligibleIds = Object.keys(VIP_PURCHASE_POINTS)
const withPoints = (points: number, claimed: number[] = []) => {
  const city = createInitialCity("vip-prop", 1)
  return { ...city, vip: { monthlyPoints: points, monthKey: "2026-06", claimedThisMonth: claimed, lastRolloverMonth: "2026-06" } }
}

describe("Property 2: VIP points and tier claims", () => {
  it("adds the catalogue points for each eligible purchase", () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...eligibleIds), { minLength: 1, maxLength: 10 }), (ids) => {
        let city = createInitialCity("vip-prop", 1)
        let expected = 0
        for (const id of ids) {
          const r = addEligiblePurchasePoints(city, id, NOW)
          expect(r.added).toBe(eligiblePurchasePoints(id))
          expected += VIP_PURCHASE_POINTS[id]
          city = r.city
        }
        expect(city.vip?.monthlyPoints).toBe(expected)
      }),
      { numRuns: 100 },
    )
  })

  it("leaves the city unchanged for non-eligible purchases", () => {
    fc.assert(
      fc.property(fc.string().filter((s) => !eligibleIds.includes(s)), (id) => {
        const city = createInitialCity("vip-prop", 1)
        const r = addEligiblePurchasePoints(city, id, NOW)
        expect(r.city).toBe(city)
        expect(r.added).toBe(0)
      }),
      { numRuns: 100 },
    )
  })

  it("grants a reached tier once and rejects repeats and unreached tiers without changes", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 6_000 }), fc.integer({ min: 0, max: VIP_MONTHLY_TIERS.length - 1 }), (points, tier) => {
        const city = withPoints(points)
        const first = claimVipTier(city, tier, NOW)
        if (points < VIP_MONTHLY_TIERS[tier].threshold) {
          expect(first).toEqual({ ok: false, code: "not_reached" })
          return
        }
        expect(first.ok).toBe(true)
        if (!first.ok) return
        const reward = VIP_MONTHLY_TIERS[tier].reward
        expect(first.city.simoleons - city.simoleons).toBe(reward.simoleons ?? 0)
        expect(first.city.cityCash - city.cityCash).toBe(reward.cityCash ?? 0)
        expect(first.city.vip?.claimedThisMonth.filter((t) => t === tier)).toHaveLength(1)
        expect(first.city.vip?.monthlyPoints).toBe(points)
        const second = claimVipTier(first.city, tier, NOW)
        expect(second).toEqual({ ok: false, code: "already_claimed" })
      }),
      { numRuns: 100 },
    )
  })

  it("rejects unknown tiers", () => {
    fc.assert(
      fc.property(fc.oneof(fc.integer({ max: -1 }), fc.integer({ min: VIP_MONTHLY_TIERS.length })), (tier) => {
        expect(claimVipTier(withPoints(10_000), tier, NOW)).toEqual({ ok: false, code: "unknown_tier" })
      }),
      { numRuns: 100 },
    )
  })
})
