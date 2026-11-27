import { describe, it, expect } from "vitest"
import fc from "fast-check"
import { claimAssignment, claimLeagueReward, leagueReward, type Assignment } from "./contest"

// Feature: buildit-mechanics-parity-rebuild, Property 2: Rewards and credits are granted exactly once
// **Validates: Requirements 10.8, 10.12**
describe("Feature: buildit-mechanics-parity-rebuild, Property 2: Rewards and credits are granted exactly once", () => {
  const assignmentArb: fc.Arbitrary<Assignment> = fc.record({
    templateId: fc.constant("t0"),
    name: fc.constant("T0"),
    target: fc.integer({ min: 1, max: 100 }),
    contestPoints: fc.integer({ min: 0, max: 50 }),
    passPoints: fc.integer({ min: 0, max: 400 }),
  })
  const pass = { points: 0, premiumUnlocked: false, premiumPlusUnlocked: false }

  it("an Assignment grants once at completion; repeat claims grant nothing and leave state unchanged", () => {
    fc.assert(
      fc.property(
        assignmentArb,
        fc.integer({ min: 0, max: 50 }),
        fc.integer({ min: 0, max: 100 }),
        fc.integer({ min: 1, max: 10 }),
        (a, week, extra, repeats) => {
          const first = claimAssignment({ pass }, a, a.target + extra, week)
          expect(first.ok).toBe(true)
          if (!first.ok) return
          const snapshot = JSON.stringify(first.state)
          for (let i = 0; i < repeats; i++) {
            const again = claimAssignment(first.state, a, a.target + extra, week)
            expect(again.ok).toBe(false)
            if (!again.ok) expect(again.code).toBe("already_claimed")
          }
          expect(JSON.stringify(first.state)).toBe(snapshot)
          expect(first.state.claimedAssignmentIds).toEqual(["t0"])
        },
      ),
      { numRuns: 100 },
    )
  })

  it("an incomplete Assignment grants nothing", () => {
    fc.assert(
      fc.property(assignmentArb, fc.integer({ min: 0, max: 50 }), (a, week) => {
        const res = claimAssignment({ pass }, a, a.target - 1, week)
        expect(res.ok).toBe(false)
      }),
      { numRuns: 100 },
    )
  })

  it("a League reward pays exactly once per week; repeats credit 0", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.integer({ min: 0, max: 60 }), { maxLength: 10 }),
        fc.integer({ min: 0, max: 60 }),
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 1, max: 10 }),
        (claimed, week, league, repeats) => {
          const prior = claimed.filter((w) => w !== week)
          const first = claimLeagueReward(prior, week, league)
          expect(first.ok).toBe(true)
          if (!first.ok) return
          expect(first.amount).toBe(leagueReward(league))
          const weeks = first.claimedWeeks
          for (let i = 0; i < repeats; i++) {
            const again = claimLeagueReward(weeks, week, league)
            expect(again).toEqual({ ok: false, code: "already_claimed", amount: 0 })
          }
          expect(weeks.filter((w) => w === week)).toHaveLength(1)
          expect(weeks).toEqual([...prior, week])
        },
      ),
      { numRuns: 100 },
    )
  })
})
