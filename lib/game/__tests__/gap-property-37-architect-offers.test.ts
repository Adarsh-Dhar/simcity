// Feature: buildit-parity-gap-closure, Property 37: Architect offers are deterministic and exactly sized
// **Validates: Requirements 14.3, 14.4**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { architectOffers, architectWindow } from "../architect"
import { ARCHITECT_ROTATION_MS, ARCHITECT_SLOT_COUNT } from "../architect.catalogue"

const TAG = "Feature: buildit-parity-gap-closure, Property 37: Architect offers are deterministic and exactly sized"

describe(TAG, () => {
  it("same window gives the same offers", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1_000_000 }), (w) => {
        expect(architectOffers(w)).toEqual(architectOffers(w))
      }),
      { numRuns: 200 },
    )
  })

  it("returns exactly ARCHITECT_SLOT_COUNT distinct items", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1_000_000 }), (w) => {
        const offers = architectOffers(w)
        expect(offers).toHaveLength(ARCHITECT_SLOT_COUNT)
        expect(new Set(offers.map((o) => o.itemId)).size).toBe(ARCHITECT_SLOT_COUNT)
      }),
      { numRuns: 200 },
    )
  })

  it("timestamps in the same rotation window map to the same offers", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.integer({ min: 0, max: ARCHITECT_ROTATION_MS - 1 }),
        (w, off) => {
          const now = w * ARCHITECT_ROTATION_MS + off
          expect(architectWindow(now)).toBe(w)
          expect(architectOffers(architectWindow(now))).toEqual(architectOffers(w))
        },
      ),
      { numRuns: 100 },
    )
  })
})
