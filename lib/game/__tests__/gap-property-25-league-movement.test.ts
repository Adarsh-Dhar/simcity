import { describe, it, expect } from "vitest"
import fc from "fast-check"
import { nextLeague, settleContestWeek, weekWindow, MAX_LEAGUE, MIN_LEAGUE, type ContestStanding } from "../contest"
import { LEAGUE_DEMOTION_POSITIONS, LEAGUE_GROUP_SIZE, LEAGUE_PROMOTION_POSITIONS } from "../contest.catalogue"

const promoteCountFor = (league: number, total: number) => Math.ceil((total * LEAGUE_PROMOTION_POSITIONS[league]) / LEAGUE_GROUP_SIZE)
const demoteCountFor = (league: number, total: number) =>
  Math.min(Math.ceil((total * LEAGUE_DEMOTION_POSITIONS[league]) / LEAGUE_GROUP_SIZE), total - promoteCountFor(league, total))

// Feature: buildit-parity-gap-closure, Property 25: League promotion and demotion bounds
// **Validates: Requirements 9.14, 9.15**
describe("Feature: buildit-parity-gap-closure, Property 25: League promotion and demotion bounds", () => {
  it("nextLeague promotes and demotes the sourced share of the group per League, and keeps the rest, within bounds", () => {
    fc.assert(
      fc.property(fc.integer({ min: MIN_LEAGUE, max: MAX_LEAGUE }), fc.integer({ min: 1, max: 200 }), (league, total) => {
        const promoteCount = promoteCountFor(league, total)
        const demoteCount = demoteCountFor(league, total)
        let promoted = 0
        let demoted = 0
        for (let rank = 1; rank <= total; rank++) {
          const next = nextLeague(league, rank, total)
          expect(next).toBeGreaterThanOrEqual(MIN_LEAGUE)
          expect(next).toBeLessThanOrEqual(MAX_LEAGUE)
          if (rank <= promoteCount) {
            expect(next).toBe(Math.min(MAX_LEAGUE, league + 1))
            promoted++
          } else if (rank > total - demoteCount) {
            expect(next).toBe(Math.max(MIN_LEAGUE, league - 1))
            demoted++
          } else {
            expect(next).toBe(league)
          }
        }
        expect(promoted).toBe(promoteCount)
        expect(demoted).toBe(demoteCount)
      }),
      { numRuns: 200 },
    )
  })

  it("matches the published positions for a group of 100", () => {
    const published = [
      { promote: 30, demote: 0 },
      { promote: 30, demote: 20 },
      { promote: 20, demote: 20 },
      { promote: 20, demote: 20 },
      { promote: 10, demote: 20 },
      { promote: 0, demote: 20 },
    ]
    published.forEach(({ promote, demote }, league) => {
      for (let rank = 1; rank <= 100; rank++) {
        const next = nextLeague(league, rank, 100)
        if (rank <= promote) expect(next).toBe(league + 1)
        else if (rank > 100 - demote) expect(next).toBe(league - 1)
        else expect(next).toBe(league)
      }
    })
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
          const promoteCount = promoteCountFor(league, total)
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
