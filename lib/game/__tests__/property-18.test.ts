// Feature: simcity-buildit-parity, Property 18: Specialization unlock is a monotonic function of Population
// **Validates: Requirements 7.2**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { SPECIALIZATIONS } from "../config"
import { isSpecializationUnlocked } from "../specializations"

const SPECS = Object.values(SPECIALIZATIONS)
const arbSpec = fc.constantFrom(...SPECS)
const arbPop = fc.integer({ min: 0, max: 1_000_000 })

describe("Property 18: Specialization unlock is a monotonic function of Population", () => {
  it("is unlocked iff population >= threshold", () => {
    fc.assert(
      fc.property(arbSpec, arbPop, (spec, pop) => {
        expect(isSpecializationUnlocked(pop, spec)).toBe(pop >= spec.unlockPopulation)
      }),
      { numRuns: 100 },
    )
  })

  it("is monotonic: once unlocked, stays unlocked at higher population", () => {
    fc.assert(
      fc.property(arbSpec, arbPop, arbPop, (spec, a, b) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a]
        if (isSpecializationUnlocked(lo, spec)) expect(isSpecializationUnlocked(hi, spec)).toBe(true)
      }),
      { numRuns: 100 },
    )
  })

  it("flips exactly at the threshold boundary", () => {
    fc.assert(
      fc.property(arbSpec, (spec) => {
        expect(isSpecializationUnlocked(spec.unlockPopulation, spec)).toBe(true)
        expect(isSpecializationUnlocked(spec.unlockPopulation - 1, spec)).toBe(false)
      }),
      { numRuns: 100 },
    )
  })
})
