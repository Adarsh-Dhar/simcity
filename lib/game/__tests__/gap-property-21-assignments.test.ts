import { describe, it, expect } from "vitest"
import fc from "fast-check"
import { assignmentChoicesForSlot, choicesPerSlot, MAX_LEAGUE } from "../contest"
import { CONTEST } from "../tuning"

// Feature: buildit-parity-gap-closure, Property 21: Weekly assignments are deterministic and exactly sized
// (reworked for slot choices, buildit-mechanics-parity-rebuild 10.1, 10.10)
// **Validates: Requirements 9.5, 9.6**
describe("Property 21: Weekly assignment slots are deterministic and exactly sized", () => {
  it("every slot offers a deterministic, distinct choice set of the sourced size", () => {
    fc.assert(
      fc.property(fc.integer({ min: -1000, max: 100000 }), fc.integer({ min: 0, max: MAX_LEAGUE }), fc.boolean(), (week, league, festival) => {
        for (let slot = 0; slot < CONTEST.assignmentsPerWeek; slot++) {
          const a = assignmentChoicesForSlot(week, league, slot, festival)
          expect(assignmentChoicesForSlot(week, league, slot, festival)).toEqual(a)
          expect(a).toHaveLength(choicesPerSlot(festival))
          expect(new Set(a.map((x) => x.id)).size).toBe(a.length)
        }
      }),
      { numRuns: 200 },
    )
  })
})
