// Feature: buildit-parity-gap-closure, Property 23: Assignment targets are league-consistent and league-monotonic
// **Validates: Requirements 9.8, 9.9**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { MAX_LEAGUE, MIN_LEAGUE, assignmentsForWeek } from "../contest"

const TAG = "Feature: buildit-parity-gap-closure, Property 23: Assignment targets are league-consistent and league-monotonic"

const week = fc.integer({ min: -50, max: 5000 })
const league = fc.integer({ min: MIN_LEAGUE, max: MAX_LEAGUE })

describe(TAG, () => {
  it("same league and week give identical targets for every account", () => {
    fc.assert(
      fc.property(week, league, (w, lg) => {
        // Targets do not depend on the account, so repeated independent calls (one per account) must agree.
        expect(assignmentsForWeek(w, lg)).toEqual(assignmentsForWeek(w, lg))
      }),
      { numRuns: 100 },
    )
  })

  it("a higher league has strictly higher target for every shared assignment", () => {
    fc.assert(
      fc.property(week, league, league, (w, a, b) => {
        fc.pre(a < b)
        const low = assignmentsForWeek(w, a)
        const high = assignmentsForWeek(w, b)
        expect(high.map((x) => x.templateId)).toEqual(low.map((x) => x.templateId))
        low.forEach((l, i) => expect(high[i].target).toBeGreaterThan(l.target))
      }),
      { numRuns: 200 },
    )
  })
})
