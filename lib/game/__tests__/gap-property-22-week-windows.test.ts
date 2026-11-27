// Feature: buildit-parity-gap-closure, Property 22: Contest week windows tile exactly
// **Validates: Requirements 9.7**
import fc from "fast-check"
import { describe, it } from "vitest"
import { CONTEST_WEEK_MS, weekIndexAt, weekWindow } from "../contest"

const TAG = "Feature: buildit-parity-gap-closure, Property 22: Contest week windows tile exactly"

describe(TAG, () => {
  it("endsAt(n) === startsAt(n+1) and each window is one week long", () => {
    fc.assert(
      fc.property(fc.integer({ min: -1000, max: 100000 }), (n) => {
        const w = weekWindow(n)
        return weekWindow(n + 1).startsAt === w.endsAt && w.endsAt - w.startsAt === CONTEST_WEEK_MS
      }),
      { numRuns: 200 },
    )
  })

  it("weekIndexAt is consistent with weekWindow", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100000 }), fc.integer({ min: 0, max: CONTEST_WEEK_MS - 1 }), (n, off) => {
        const w = weekWindow(n)
        const t = w.startsAt + off
        return (
          weekIndexAt(t) === n &&
          weekIndexAt(w.startsAt) === n &&
          weekIndexAt(w.endsAt) === n + 1 &&
          weekIndexAt(w.endsAt - 1) === n
        )
      }),
      { numRuns: 200 },
    )
  })
})
