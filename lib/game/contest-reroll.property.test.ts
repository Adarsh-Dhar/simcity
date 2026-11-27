// Feature: buildit-mechanics-parity-rebuild, Property 18: Reroll replaces the assignment and decrements the counter
// **Validates: Requirements 10.6, 10.7**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { advanceSlotProgress, initialSlotState, MAX_LEAGUE, pickAssignmentChoice, reroll } from "./contest"
import { ASSIGNMENT_SLOTS } from "./contest.catalogue"

const stateArb = fc
  .record({
    week: fc.integer({ min: 0, max: 1000 }),
    league: fc.integer({ min: 0, max: MAX_LEAGUE }),
    slot: fc.integer({ min: 0, max: ASSIGNMENT_SLOTS - 1 }),
    festival: fc.boolean(),
    rerolls: fc.integer({ min: 0, max: 4 }),
    pick: fc.boolean(),
    now: fc.integer({ min: 0, max: 1_000_000 }),
  })
  .map((p) => {
    let s = initialSlotState(p.week, p.league, p.slot, p.festival)
    for (let i = 0; i < p.rerolls; i++) {
      const r = reroll(s, 10)
      if ("error" in r) throw new Error(r.error)
      s = r.state
    }
    if (p.pick) {
      const picked = pickAssignmentChoice(s, s.offered[0], p.now)
      if ("error" in picked) throw new Error(picked.error)
      s = advanceSlotProgress(picked, 1, p.now)
      if (s.status === "completed") s = picked
    }
    return s
  })

describe("Property 18: reroll", () => {
  it("replaces the choice set and decrements the counter by exactly 1", () => {
    fc.assert(
      fc.property(stateArb, fc.integer({ min: 1, max: 20 }), (state, remaining) => {
        const r = reroll(state, remaining)
        expect("error" in r).toBe(false)
        if ("error" in r) return
        expect(r.remainingRerolls).toBe(remaining - 1)
        expect(r.state.offered.length).toBeGreaterThan(0)
        expect(r.state.offered.some((id, i) => id !== state.offered[i]) || r.state.offered.length !== state.offered.length).toBe(true)
        expect(r.state.status).toBe("offered")
        expect(r.state.pickedId).toBeUndefined()
        expect(r.state.endsAt).toBeUndefined()
        expect(r.state.progress).toBe(0)
      }),
      { numRuns: 100 },
    )
  })

  it("rejects a reroll with 0 remaining, reporting 0", () => {
    fc.assert(
      fc.property(stateArb, (state) => {
        const before = JSON.stringify(state)
        const r = reroll(state, 0)
        expect(r).toEqual({ error: "no_rerolls_remaining", remainingRerolls: 0 })
        expect(JSON.stringify(state)).toBe(before)
      }),
      { numRuns: 100 },
    )
  })
})
