import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { assignmentChoicesForSlot, choicesPerSlot } from "./contest"

// Feature: buildit-mechanics-parity-rebuild, Property 5: Generators are pure functions of their documented inputs
// **Validates: Requirements 10.10**

const weekArb = fc.integer({ min: 0, max: 5000 })
const leagueArb = fc.integer({ min: 0, max: 20 })
const slotArb = fc.integer({ min: 0, max: 4 })
const genArb = fc.integer({ min: 0, max: 5 })

describe("Property 5: assignmentChoicesForSlot is a pure function of its inputs", () => {
  it("returns structurally identical output for identical inputs, even after unrelated calls", () => {
    fc.assert(
      fc.property(
        weekArb, leagueArb, slotArb, fc.boolean(), genArb,
        weekArb, leagueArb, slotArb, fc.boolean(), genArb,
        (w, l, s, f, g, w2, l2, s2, f2, g2) => {
          const first = assignmentChoicesForSlot(w, l, s, f, g)
          // Unrelated generator calls in between must not influence the result.
          assignmentChoicesForSlot(w2, l2, s2, f2, g2)
          const second = assignmentChoicesForSlot(w, l, s, f, g)
          expect(second).toEqual(first)
          expect(first.map((d) => d.id)).toEqual(second.map((d) => d.id))
        },
      ),
      { numRuns: 100 },
    )
  })

  it("output has the documented size, unique ids, and omitted generation equals generation 0", () => {
    fc.assert(
      fc.property(weekArb, leagueArb, slotArb, fc.boolean(), genArb, (w, l, s, f, g) => {
        const set = assignmentChoicesForSlot(w, l, s, f, g)
        expect(set).toHaveLength(choicesPerSlot(f))
        expect(new Set(set.map((d) => d.id)).size).toBe(set.length)
        expect(set.some((d) => d.festival)).toBe(f)
        expect(assignmentChoicesForSlot(w, l, s, f)).toEqual(assignmentChoicesForSlot(w, l, s, f, 0))
      }),
      { numRuns: 100 },
    )
  })
})
