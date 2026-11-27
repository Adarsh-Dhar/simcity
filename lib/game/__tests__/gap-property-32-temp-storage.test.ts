// Feature: buildit-parity-gap-closure, Property 32: Temp Storage boost is time-gated and additive
// **Validates: Requirements 12.5, 12.6, 12.7**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity, settle, storageCapacity } from "../engine"

describe("Feature: buildit-parity-gap-closure, Property 32: Temp Storage boost is time-gated and additive", () => {
  it("capacity adds amount iff now < until; settle removes it at/after until", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10_000 }),
        fc.integer({ min: 1_000_000, max: 2_000_000_000 }),
        fc.integer({ min: -100_000, max: 100_000 }),
        (amount, until, offset) => {
          const now = until + offset
          const base = createInitialCity("p32", now)
          const withTemp = { ...base, tempStorage: { amount, until } }
          const baseCap = storageCapacity(base, now)
          expect(storageCapacity(withTemp, now)).toBe(offset < 0 ? baseCap + amount : baseCap)

          const settled = settle({ ...withTemp, lastSettledAt: now }, now).state
          if (offset >= 0) {
            expect(settled.tempStorage).toBeUndefined()
            expect(storageCapacity(settled, now)).toBe(storageCapacity(base, now))
          } else {
            expect(settled.tempStorage).toEqual({ amount, until })
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})
