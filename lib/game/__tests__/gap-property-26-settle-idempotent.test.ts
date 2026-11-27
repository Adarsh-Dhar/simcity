import { describe, it, expect } from "vitest"
import fc from "fast-check"
import { settleContestWeek, weekWindow, MAX_LEAGUE, MIN_LEAGUE, type ContestStanding } from "../contest"

// Feature: buildit-parity-gap-closure, Property 26: Contest settlement is idempotent
// **Validates: Requirements 9.17**
describe("Feature: buildit-parity-gap-closure, Property 26: Contest settlement is idempotent", () => {
  it("settling the same week twice leaves the table unchanged after the first settlement", () => {
    const standing = fc.record({
      league: fc.integer({ min: MIN_LEAGUE, max: MAX_LEAGUE }),
      points: fc.integer({ min: 0, max: 100000 }),
      progress: fc.dictionary(fc.constantFrom("a", "b", "c"), fc.integer({ min: 0, max: 50 })),
      settledWeekIndex: fc.option(fc.integer({ min: 0, max: 20 }), { nil: null }),
      rewardsGranted: fc.integer({ min: 0, max: 100000 }),
    })
    fc.assert(
      fc.property(
        fc.array(standing, { minLength: 0, maxLength: 40 }),
        fc.integer({ min: 1, max: 30 }),
        fc.integer({ min: 0, max: 1000 }),
        (rows, week, offset) => {
          const accounts: ContestStanding[] = rows.map((r, i) => ({
            ...r,
            accountId: `acct-${String(i).padStart(3, "0")}`,
          }))
          const now = weekWindow(week).startsAt + offset
          const once = settleContestWeek(accounts, now)
          const twice = settleContestWeek(once, now)
          expect(twice).toEqual(once)
        },
      ),
      { numRuns: 200 },
    )
  })
})
