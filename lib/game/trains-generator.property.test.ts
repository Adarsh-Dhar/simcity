import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { generateDeliveryTask } from "./railDispatch"

// Feature: buildit-mechanics-parity-rebuild, Property 5: Generators are pure functions of their documented inputs
describe("Property 5: generateDeliveryTask is a pure function of its inputs", () => {
  it("identical (slotIndex, rank, seed, now) yields structurally identical tasks; unrelated calls do not interfere", () => {
    // **Validates: Requirements 4.10**
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 1, max: 60 }),
        fc.string({ maxLength: 24 }),
        fc.integer({ min: 0, max: 2_000_000_000 }),
        fc.tuple(fc.integer({ min: 0, max: 5 }), fc.integer({ min: 1, max: 60 }), fc.string({ maxLength: 12 })),
        (slot, rank, seed, now, other) => {
          const a = generateDeliveryTask(slot, rank, seed, now)
          // Unrelated generator call in between (simulates other state/sessions).
          generateDeliveryTask(other[0], other[1], other[2], 1)
          const b = generateDeliveryTask(slot, rank, seed, now)
          expect(b).toStrictEqual(a)
          // `now` only offsets expiresAt.
          const c = generateDeliveryTask(slot, rank, seed)
          expect({ ...a, expiresAt: 0 }).toStrictEqual({ ...c, expiresAt: 0 })
          expect(a.expiresAt).toBe(now + a.timeLimitMs)
        },
      ),
      { numRuns: 200 },
    )
  })
})
