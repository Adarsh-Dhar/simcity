// Feature: buildit-parity-gap-closure, Property 38: VIP points and tier claims
// Rewritten by buildit-mechanics-parity-rebuild task 9.1: monthly tiers replace the permanent milestones and VIP_RATE.
// **Validates: Requirements 14.6, 14.7**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "../engine"
import { VIP_MONTHLY_TIERS, checkVipTierClaim, claimVipTier } from "../vip"

const TAG = "Feature: buildit-parity-gap-closure, Property 38: VIP points and tier claims"
const NOW = Date.UTC(2026, 5, 10, 12)
const tierIndexArb = fc.integer({ min: 0, max: VIP_MONTHLY_TIERS.length - 1 })

describe(TAG, () => {
  it("a tier is granted once; a repeat claim grants nothing", () => {
    fc.assert(
      fc.property(tierIndexArb, fc.integer({ min: 0, max: 100_000 }), (tier, extra) => {
        const base = createInitialCity("gap-p38", 1_000)
        const city = { ...base, vip: { monthlyPoints: VIP_MONTHLY_TIERS[tier].threshold + extra, monthKey: "2026-06", claimedThisMonth: [] } }
        const first = claimVipTier(city, tier, NOW)
        expect(first.ok).toBe(true)
        if (!first.ok) return
        const reward = VIP_MONTHLY_TIERS[tier].reward
        expect(first.city.simoleons).toBe(city.simoleons + (reward.simoleons ?? 0))
        expect(first.city.cityCash).toBe(city.cityCash + (reward.cityCash ?? 0))
        expect(claimVipTier(first.city, tier, NOW)).toEqual({ ok: false, code: "already_claimed" })
      }),
      { numRuns: 100 },
    )
  })

  it("claims below the tier threshold are rejected", () => {
    fc.assert(
      fc.property(tierIndexArb, fc.integer({ min: 1, max: 50 }), (tier, deficit) => {
        const points = Math.max(0, VIP_MONTHLY_TIERS[tier].threshold - deficit)
        expect(checkVipTierClaim(points, [], tier)).toEqual({ ok: false, code: "not_reached" })
      }),
      { numRuns: 100 },
    )
  })
})
