// Feature: mayors-network-online, Property 23: A Player casts at most one vote per submission
// **Validates: Requirements 27.13**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { castVote, newCompetition, submitEntry, voteCount, type Competition } from "../competitions"

const playerIds = ["p1", "p2", "p3", "p4"]
const playerId = fc.constantFrom(...playerIds)

const W = { startsAt: 1_000_000, submissionEndsAt: 2_000_000, votingEndsAt: 3_000_000 }
const OPEN = 1_500_000
const VOTING = 2_500_000

const submitters = fc.subarray(playerIds, { minLength: 1 })
const attempts = fc.array(fc.record({ voter: playerId, target: playerId }), { maxLength: 60 })

function build(subs: string[]): Competition {
  let c = newCompetition(W)
  for (const p of subs) {
    const r = submitEntry(c, p, { p }, OPEN)
    if (r.ok) c = r.competition
  }
  return c
}

describe("Property 23: a Player casts at most one vote per submission", () => {
  it("no voter appears more than once on any submission, for any attempt sequence", () => {
    fc.assert(
      fc.property(submitters, attempts, (subs, seq) => {
        let c = build(subs)
        for (const a of seq) {
          const r = castVote(c, a.voter, a.target, VOTING)
          if (r.ok) c = r.competition
        }
        for (const s of c.submissions) {
          expect(new Set(s.voters).size).toBe(s.voters.length)
          for (const v of playerIds) {
            expect(s.voters.filter((x) => x === v).length).toBeLessThanOrEqual(1)
          }
          expect(s.voters).not.toContain(s.playerId)
          expect(voteCount(c, s.playerId)).toBe(s.voters.length)
        }
      }),
      { numRuns: 200 },
    )
  })

  it("a repeated vote is rejected and leaves the count unchanged", () => {
    fc.assert(
      fc.property(submitters, playerId, playerId, (subs, voter, target) => {
        const c = build(subs)
        const first = castVote(c, voter, target, VOTING)
        if (!first.ok) return
        const again = castVote(first.competition, voter, target, VOTING)
        expect(again).toEqual({ ok: false, error: "duplicate_vote" })
        expect(voteCount(first.competition, target)).toBe(1)
      }),
      { numRuns: 200 },
    )
  })
})
