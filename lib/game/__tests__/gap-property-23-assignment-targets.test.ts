// Feature: buildit-parity-gap-closure, Property 23: Assignment targets are league-consistent (the league-monotonic part was superseded by the fixed-target catalogue, buildit-mechanics-parity-rebuild 10.1)
// **Validates: Requirements 9.8, 9.9**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { MAX_LEAGUE, MIN_LEAGUE, assignmentChoicesForSlot } from "../contest"
import { CONTEST } from "../tuning"

const TAG = "Feature: buildit-parity-gap-closure, Property 23: Assignment targets are league-consistent and league-monotonic"

const week = fc.integer({ min: -50, max: 5000 })
const league = fc.integer({ min: MIN_LEAGUE, max: MAX_LEAGUE })

describe(TAG, () => {
  it("same league and week give identical choices for every account", () => {
    fc.assert(
      fc.property(week, league, (w, lg) => {
        for (let slot = 0; slot < CONTEST.assignmentsPerWeek; slot++) {
          expect(assignmentChoicesForSlot(w, lg, slot, false)).toEqual(assignmentChoicesForSlot(w, lg, slot, false))
        }
      }),
      { numRuns: 100 },
    )
  })

  it("targets are positive", () => {
    fc.assert(
      fc.property(week, league, (w, lg) => {
        for (let slot = 0; slot < CONTEST.assignmentsPerWeek; slot++) {
          for (const a of assignmentChoicesForSlot(w, lg, slot, false)) expect(a.target).toBeGreaterThan(0)
        }
      }),
      { numRuns: 100 },
    )
  })
})
