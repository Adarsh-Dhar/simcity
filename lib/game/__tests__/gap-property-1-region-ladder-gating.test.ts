// Feature: buildit-parity-gap-closure, Property 1: Region ladder gating is monotonic in level and population
// **Validates: Requirements 4.6, 4.7, 4.8, 4.9**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { FIRST_REGION_CAPITAL_LEVEL } from "../config"
import { OFFICIAL_REGIONS } from "../regions.catalogue"
import { regionUnlockStatus } from "../satellite"

const arbLevel = fc.integer({ min: 0, max: 200 })
const arbPop = fc.integer({ min: 0, max: 50_000_000 })

describe("Feature: buildit-parity-gap-closure, Property 1: Region ladder gating is monotonic in level and population", () => {
  const [first, ...rest] = OFFICIAL_REGIONS

  it("first region unlocks iff level >= FIRST_REGION_CAPITAL_LEVEL, regardless of population", () => {
    fc.assert(
      fc.property(arbLevel, arbPop, (level, pop) => {
        expect(regionUnlockStatus(first.id, level, pop)?.unlocked).toBe(level >= FIRST_REGION_CAPITAL_LEVEL)
      }),
      { numRuns: 100 },
    )
  })

  it("other ladder regions unlock iff population >= milestone, regardless of level", () => {
    fc.assert(
      fc.property(fc.constantFrom(...rest), arbLevel, arbPop, (region, level, pop) => {
        expect(regionUnlockStatus(region.id, level, pop)?.unlocked).toBe(pop >= (region.gate.kind === "population" ? region.gate.threshold : Infinity))
      }),
      { numRuns: 100 },
    )
  })

  it("unlock is monotonic: raising level or population never relocks a region", () => {
    fc.assert(
      fc.property(fc.constantFrom(...OFFICIAL_REGIONS), arbLevel, arbPop, arbLevel, arbPop, (region, l, p, dl, dp) => {
        const before = regionUnlockStatus(region.id, l, p)?.unlocked
        const after = regionUnlockStatus(region.id, l + dl, p + dp)?.unlocked
        if (before) expect(after).toBe(true)
      }),
      { numRuns: 100 },
    )
  })
})
