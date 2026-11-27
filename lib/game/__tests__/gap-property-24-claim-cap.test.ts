import { describe, it, expect } from "vitest"
import fc from "fast-check"
import { claimAssignment, type Assignment, type AssignmentClaimState } from "../contest"
import { CONTEST } from "../tuning"

// Feature: buildit-parity-gap-closure, Property 24: Assignment claim is idempotent and cap-respecting regardless of order
// **Validates: Requirements 9.11, 9.12**
describe("Feature: buildit-parity-gap-closure, Property 24: Assignment claim is idempotent and cap-respecting regardless of order", () => {
  const assignmentsArb = fc
    .array(
      fc.record({
        target: fc.integer({ min: 1, max: 100 }),
        contestPoints: fc.integer({ min: 0, max: 50 }),
        passPoints: fc.integer({ min: 0, max: 400 }),
      }),
      { minLength: 1, maxLength: 12 },
    )
    .map((rows): Assignment[] => rows.map((r, i) => ({ ...r, templateId: `t${i}`, name: `T${i}` })))

  it("grants each Assignment at most once and never exceeds the weekly cap in any claim order", () => {
    fc.assert(
      fc.property(
        assignmentsArb,
        fc.array(fc.nat(), { minLength: 1, maxLength: 40 }),
        fc.integer({ min: 0, max: 50 }),
        (assignments, picks, week) => {
          let state: AssignmentClaimState = {
            pass: { points: 0, premiumUnlocked: false, premiumPlusUnlocked: false },
          }
          const seen = new Set<string>()
          let total = 0
          for (const p of picks) {
            const a = assignments[p % assignments.length]
            const res = claimAssignment(state, a, a.target, week)
            if (seen.has(a.templateId)) {
              expect(res.ok).toBe(false)
              if (!res.ok) expect(res.code).toBe("already_claimed")
            } else {
              expect(res.ok).toBe(true)
              if (res.ok) {
                seen.add(a.templateId)
                total += res.passPointsGranted
                expect(res.passPointsGranted).toBeLessThanOrEqual(a.passPoints)
                state = res.state
              }
            }
            expect(total).toBeLessThanOrEqual(CONTEST.weeklyPassPointCap)
            expect(state.assignmentPassPointsGrantedThisWeek ?? 0).toBe(total)
          }
        },
      ),
      { numRuns: 100 },
    )
  })

  it("total granted is the same for any claim order of the same Assignment set", () => {
    fc.assert(
      fc.property(assignmentsArb, fc.integer({ min: 0, max: 50 }), (assignments, week) => {
        const run = (list: Assignment[]) => {
          let state: AssignmentClaimState = {
            pass: { points: 0, premiumUnlocked: false, premiumPlusUnlocked: false },
          }
          let total = 0
          for (const a of list) {
            const res = claimAssignment(state, a, a.target, week)
            if (res.ok) {
              total += res.passPointsGranted
              state = res.state
            }
          }
          return total
        }
        const forward = run(assignments)
        const backward = run([...assignments].reverse())
        const expected = Math.min(
          CONTEST.weeklyPassPointCap,
          assignments.reduce((s, a) => s + a.passPoints, 0),
        )
        expect(forward).toBe(expected)
        expect(backward).toBe(expected)
      }),
      { numRuns: 100 },
    )
  })
})
