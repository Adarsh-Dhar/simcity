// Feature: buildit-parity-gap-closure, Property 17: Future District founding is a level-and-uniqueness gate
// **Validates: Requirements 8.2, 8.3, 8.4**
import fc from "fast-check"
import { describe, it } from "vitest"
import { FUTURE_DISTRICT_CAPITAL_LEVEL, checkFutureDistrictCreation } from "../future"

const arbLevel = fc.integer({ min: 0, max: 500 })

describe("Feature: buildit-parity-gap-closure, Property 17: Future District founding is a level-and-uniqueness gate", () => {
  it("succeeds iff level >= 30 and no existing Future District; errors map to the failing gate", () => {
    fc.assert(
      fc.property(arbLevel, fc.boolean(), (level, has) => {
        const r = checkFutureDistrictCreation(level, has)
        if (has) return !r.ok && r.error === "limit_reached"
        if (level < FUTURE_DISTRICT_CAPITAL_LEVEL) return !r.ok && r.error === "locked"
        return r.ok === true
      }),
      { numRuns: 200 },
    )
  })

  it("is monotonic in level when no Future District exists", () => {
    fc.assert(
      fc.property(arbLevel, arbLevel, (a, b) => {
        const lo = Math.min(a, b)
        const hi = Math.max(a, b)
        return !checkFutureDistrictCreation(lo, false).ok || checkFutureDistrictCreation(hi, false).ok
      }),
      { numRuns: 200 },
    )
  })
})
