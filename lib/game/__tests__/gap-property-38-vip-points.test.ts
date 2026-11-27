// Feature: buildit-parity-gap-closure, Property 38: VIP points and milestone claims
// **Validates: Requirements 14.6, 14.7**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "../engine"
import { VIP_MILESTONES, VIP_RATE, applyVipReward, checkVipClaim, vipPointsForSpend } from "../vip"

const TAG = "Feature: buildit-parity-gap-closure, Property 38: VIP points and milestone claims"

describe(TAG, () => {
  it("points for a spend equal spend * VIP_RATE and are additive", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100_000 }), fc.integer({ min: 1, max: 100_000 }), (a, b) => {
        expect(vipPointsForSpend(a)).toBe(a * VIP_RATE)
        expect(vipPointsForSpend(a + b)).toBe(vipPointsForSpend(a) + vipPointsForSpend(b))
      }),
      { numRuns: 200 },
    )
  })

  it("a milestone is granted once; a repeat claim grants nothing", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...VIP_MILESTONES),
        fc.integer({ min: 0, max: 100_000 }),
        fc.integer({ min: 0, max: 1_000_000 }),
        (milestone, extra, now) => {
          const points = milestone.points + extra
          const city = createInitialCity("gap-p38", 1_000)

          const first = checkVipClaim(points, [], milestone.id)
          expect(first.ok).toBe(true)
          if (!first.ok) return
          const after = applyVipReward(city, first.milestone, now)
          expect(after.simoleons).toBe(city.simoleons + (milestone.reward.simoleons ?? 0))
          expect(after.cityCash).toBe(city.cityCash + (milestone.reward.cityCash ?? 0))

          const second = checkVipClaim(points, [milestone.id], milestone.id)
          expect(second).toEqual({ ok: false, code: "already_claimed" })
        },
      ),
      { numRuns: 100 },
    )
  })

  it("claims below the milestone threshold are rejected", () => {
    fc.assert(
      fc.property(fc.constantFrom(...VIP_MILESTONES), fc.integer({ min: 1, max: 500 }), (milestone, deficit) => {
        const res = checkVipClaim(milestone.points - deficit, [], milestone.id)
        expect(res).toEqual({ ok: false, code: "not_reached" })
      }),
      { numRuns: 100 },
    )
  })
})
