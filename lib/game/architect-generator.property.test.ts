import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { ARCHITECT_POOL, ARCHITECT_SLOT_COUNT, architectOffers, architectWindow } from "./architect"

describe("architect offers generator", () => {
  // Feature: buildit-mechanics-parity-rebuild, Property 5: Generators are pure functions of their documented inputs
  // **Validates: Requirements 16.8**
  it("returns structurally identical offers for the same rotation index", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1_000_000 }), (w) => {
        const a = architectOffers(w)
        // Unrelated activity between calls must not affect the result.
        architectOffers(w + 1)
        const b = architectOffers(w)
        expect(b).toEqual(a)
        expect(JSON.stringify(b)).toBe(JSON.stringify(a))
        expect(a).toHaveLength(Math.min(ARCHITECT_SLOT_COUNT, ARCHITECT_POOL.length))
        expect(new Set(a.map((o) => o.itemId)).size).toBe(a.length)
      }),
      { numRuns: 100 },
    )
  })

  it("gives the same offers for any two times in the same rotation", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e12 }), fc.integer({ min: 0, max: 1e12 }), (t1, t2) => {
        fc.pre(architectWindow(t1) === architectWindow(t2))
        expect(architectOffers(architectWindow(t1))).toEqual(architectOffers(architectWindow(t2)))
      }),
      { numRuns: 100 },
    )
  })
})
