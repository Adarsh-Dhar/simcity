import { describe, it, expect } from "vitest"
import fc from "fast-check"
import { assignmentsForWeek, MAX_LEAGUE } from "../contest"
import { CONTEST } from "../tuning"

// Feature: buildit-parity-gap-closure, Property 21: Weekly assignments are deterministic and exactly sized
// **Validates: Requirements 9.5, 9.6**
describe("Property 21: Weekly assignments are deterministic and exactly sized", () => {
  it("is deterministic and returns exactly assignmentsPerWeek distinct templates", () => {
    fc.assert(
      fc.property(fc.integer({ min: -1000, max: 100000 }), fc.integer({ min: 0, max: MAX_LEAGUE }), (week, league) => {
        const a = assignmentsForWeek(week, league)
        const b = assignmentsForWeek(week, league)
        expect(b).toEqual(a)
        expect(a).toHaveLength(CONTEST.assignmentsPerWeek)
        expect(new Set(a.map((x) => x.templateId)).size).toBe(CONTEST.assignmentsPerWeek)
      }),
      { numRuns: 200 },
    )
  })
})
