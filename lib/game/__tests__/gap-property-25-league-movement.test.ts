import { describe, it, expect } from "vitest"
import fc from "fast-check"
import { nextLeague, settleContestWeek, weekWindow, MAX_LEAGUE, MIN_LEAGUE, type ContestStanding } from "../contest"
import { CONTEST } from "../tuning"

// Feature: buildit-parity-gap-closure, Property 25: League promotion and demotion bounds
// **Validates: Requirements 9.14, 9.15**
describe("Feature: buildit-parity-gap-closure, Property 25: League promotion and demotion bounds", () => {
  it("nextLeague promotes the top ceil(count*0.2), demotes the bottom, and keeps the rest, within bounds", () => {
    fc.assert(
      fc.property(fc.integer({ min: MIN_LEAGUE, max: MAX_LEAGUE }), fc.integer({ min: 1, max: 200 }), (league, total) => {
        const promoteCount = Math.ceil(total * CONTEST.promotionFraction)
        let promoted = 0
        let demoted = 0
        for (let rank = 1; rank <= total; rank++) {
          const next = nextLeague(league, rank, total)
          expect(next).toBeGreaterThanOrEqual(MIN_LEAGUE)
          expect(next).toBeLessThanOrEqual(MAX_LEAGUE)
          if (rank <= promoteCount) {
            expect(next).toBe(Math.min(MAX_LEAGUE, league + 1))
            promoted++
          } else if (next !== league) {
            expect(next).toBe(league - 1)
            // Demotion only applies to the bottom ranks, never to the promoted group.
            expect(rank).toBeGreaterThan(promoteCount)
            demoted++
          } else if (league === MIN_LEAGUE) {
            // Bottom ranks at League 0 stay at the floor.
            expect(next).toBe(MIN_LEAGUE)
          }
        }
        expect(promoted).toBe(promoteCount)
        if (league > MIN_LEAGUE) {
          // Demoted accounts are a contiguous bottom block no larger than the promoted group.
          expect(demoted).toBeLessThanOrEqual(promoteCount)
          for (let rank = total; rank > total - demoted; rank--) {
            expect(nextLeague(league, rank, total)).toBe(league - 1)
          }
          for (let rank = promoteCount + 1; rank <= total - demoted; rank++) {
            expect(nextLeague(league, rank, total)).toBe(league)
          }
        }
      }),
      { numRuns: 200 },
    )
  })

  it("settleContestWeek moves accounts by at most one League within 0..5 following rank", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: MIN_LEAGUE, max: MAX_LEAGUE }),
        fc.uniqueArray(fc.integer({ min: 0, max: 100000 }), { minLength: 1, maxLength: 60 }),
        (league, pointsList) => {
          const accounts: ContestStanding[] = pointsList.map((points, i) => ({
            accountId: `acct-${String(i).padStart(3, "0")}`,
            league,
            points,
            progress: {},
            settledWeekIndex: null,
            rewardsGranted: 0,
          }))
          const now = weekWindow(5).startsAt + 1
          const out = settleContestWeek(accounts, now)
          const total = accounts.length
          const promoteCount = Math.ceil(total * CONTEST.promotionFraction)
          const ranked = accounts.slice().sort((a, b) => b.points - a.points)
          ranked.forEach((a, i) => {
            const after = out.find((o) => o.accountId === a.accountId)!.league
            expect(after).toBeGreaterThanOrEqual(MIN_LEAGUE)
            expect(after).toBeLessThanOrEqual(MAX_LEAGUE)
            if (i < promoteCount) expect(after).toBe(Math.min(MAX_LEAGUE, league + 1))
            else expect([league, Math.max(MIN_LEAGUE, league - 1)]).toContain(after)
          })
          const promotedCount = out.filter((o) => o.league === Math.min(MAX_LEAGUE, league + 1) && league < MAX_LEAGUE).length
          if (league < MAX_LEAGUE) expect(promotedCount).toBe(promoteCount)
        },
      ),
      { numRuns: 200 },
    )
  })
})
