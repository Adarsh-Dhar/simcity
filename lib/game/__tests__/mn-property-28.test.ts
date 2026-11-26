// Feature: mayors-network-online, Property 28: Club score equals the sum of member scores
// **Validates: Requirements 30.10**
import { describe, it } from "vitest"
import fc from "fast-check"
import { CITY_WARS_POINTS, applyAction, newRound, sumMemberScores } from "../cityWars"

const START = 1_000_000
const kinds = [...Object.keys(CITY_WARS_POINTS), "nonQualifying", "visit"]

const arbStep = fc.record({
  account: fc.constantFrom("a1", "a2", "a3", "a4", "a5"),
  club: fc.constantFrom("A", "B", "C"),
  kind: fc.constantFrom(...kinds),
  // offsets around the round window, including before start and after end
  offset: fc.integer({ min: -1000, max: 2 * 24 * 3600 * 1000 * 10 }),
})

describe("Property 28: Club score equals the sum of member scores", () => {
  it("clubScores[club] === sumMemberScores(club) after any action sequence", () => {
    fc.assert(
      fc.property(fc.array(arbStep, { maxLength: 60 }), (steps) => {
        let r = newRound("A", "B", START)
        for (const s of steps) {
          r = applyAction(r, s.account, s.club, s.kind, START + s.offset)
          for (const c of [r.clubA, r.clubB]) {
            if ((r.clubScores[c] ?? 0) !== sumMemberScores(r, c)) return false
          }
        }
        return true
      }),
      { numRuns: 200 },
    )
  })
})
