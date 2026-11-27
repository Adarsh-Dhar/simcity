// Feature: buildit-mechanics-parity-rebuild, Property 4: Rejected requests leave the entire city state unchanged
// **Validates: Requirements 10.4**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { advanceSlotProgress, initialSlotState, MAX_LEAGUE, pickAssignmentChoice } from "./contest"
import { ASSIGNMENT_SLOTS } from "./contest.catalogue"

const baseArb = fc.record({
  week: fc.integer({ min: 0, max: 1000 }),
  league: fc.integer({ min: 0, max: MAX_LEAGUE }),
  slot: fc.integer({ min: 0, max: ASSIGNMENT_SLOTS - 1 }),
  festival: fc.boolean(),
  now: fc.integer({ min: 0, max: 1_000_000 }),
})

describe("Property 4: rejected picks leave slot state unchanged", () => {
  it("duplicate pick on an active or completed slot is rejected without mutation", () => {
    fc.assert(
      fc.property(baseArb, fc.boolean(), fc.nat({ max: 5 }), (p, complete, idx) => {
        const s0 = initialSlotState(p.week, p.league, p.slot, p.festival)
        let s = pickAssignmentChoice(s0, s0.offered[0], p.now)
        if ("error" in s) throw new Error(s.error)
        if (complete) s = advanceSlotProgress(s, s.target ?? 1, p.now)
        const before = structuredClone(s)
        const r = pickAssignmentChoice(s, s0.offered[idx % s0.offered.length], p.now + 1)
        expect(r).toEqual({ error: "slot_already_picked" })
        expect(s).toEqual(before)
      }),
      { numRuns: 100 },
    )
  })

  it("pick of an unoffered id is rejected without mutation", () => {
    fc.assert(
      fc.property(baseArb, fc.string(), (p, id) => {
        const s = initialSlotState(p.week, p.league, p.slot, p.festival)
        fc.pre(!s.offered.includes(id))
        const before = structuredClone(s)
        expect(pickAssignmentChoice(s, id, p.now)).toEqual({ error: "choice_not_offered" })
        expect(s).toEqual(before)
      }),
      { numRuns: 100 },
    )
  })
})
