import fc from "fast-check"
import { describe, it } from "vitest"
import { nextLeague, rankStandings, settleContestWeek, type ContestStanding } from "./contest"

// Feature: buildit-mechanics-parity-rebuild, Property 20: League ranking matches a reference sort
// **Validates: Requirements 10.9**

type Row = { accountId: string; points: number }

/** Independent reference: rank = 1 + number of rows strictly ahead (more points, or equal points and smaller id). */
function referenceRank(rows: readonly Row[], r: Row): number {
  let ahead = 0
  for (const o of rows) {
    if (o.points > r.points || (o.points === r.points && o.accountId < r.accountId)) ahead++
  }
  return ahead + 1
}

const rowsArb = fc
  .uniqueArray(fc.string({ minLength: 1, maxLength: 6 }), { minLength: 0, maxLength: 30 })
  .chain((ids) =>
    fc.tuple(...ids.map((accountId) => fc.integer({ min: 0, max: 20 }).map((points) => ({ accountId, points })))),
  )
  .map((rows) => rows as Row[])

describe("Property 20: League ranking matches a reference sort", () => {
  it("rankStandings assigns each player the reference rank", () => {
    fc.assert(
      fc.property(rowsArb, (rows) => {
        const ranked = rankStandings(rows)
        if (ranked.length !== rows.length) return false
        return ranked.every((r, i) => referenceRank(rows, r) === i + 1)
      }),
      { numRuns: 200 },
    )
  })

  it("settled leagues follow nextLeague applied to the reference rank", () => {
    fc.assert(
      fc.property(rowsArb, fc.integer({ min: 0, max: 5 }), (rows, league) => {
        const now = 1_800_000_000_000
        const standings: ContestStanding[] = rows.map((r) => ({
          accountId: r.accountId,
          league,
          points: r.points,
          progress: {},
          settledWeekIndex: null,
          rewardsGranted: 0,
        }))
        const out = settleContestWeek(standings, now)
        return out.every((s, i) => s.league === nextLeague(league, referenceRank(rows, rows[i]), rows.length))
      }),
      { numRuns: 200 },
    )
  })
})
