// Feature: buildit-mechanics-parity-rebuild, Property 4: Rejected requests leave the entire city state unchanged
// **Validates: Requirements 15.6, 15.7**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { CAPITAL_REGION_ID, setRegionTimeOfDay, TIME_SETTING_MAX } from "./lighting"
import type { CityState } from "./types"

const OWNED = [CAPITAL_REGION_ID, "green_valley"] as const
const base = createInitialCity("c", 0)
const locked: CityState = { ...base, regionTimeSettings: { [CAPITAL_REGION_ID]: 7 } }
const unlocked: CityState = { ...locked, timeControlUnlocked: true }

const validValue = fc.oneof(
  fc.integer({ min: 0, max: 2399 }).map((n) => n / 100),
  fc.constantFrom("cycle", "sunrise", "noon", "sunset", "midnight"),
)
const badValue = fc.oneof(
  fc.double({ min: -1e6, max: -0.01, noNaN: true }),
  fc.double({ min: TIME_SETTING_MAX + 0.01, max: 1e6, noNaN: true }),
  fc.constantFrom(NaN, Infinity, -Infinity),
  fc.string().filter((s) => !["cycle", "sunrise", "noon", "sunset", "midnight"].includes(s)),
  fc.constantFrom(null, undefined, {}, [], true),
)

describe("Feature: buildit-mechanics-parity-rebuild, Property 4: Rejected requests leave the entire city state unchanged", () => {
  it("rejects every value while time control is locked", () => {
    fc.assert(
      fc.property(fc.constantFrom(...OWNED), fc.oneof(validValue, badValue), (region, value) => {
        const snapshot = structuredClone(locked)
        const r = setRegionTimeOfDay(locked, region, value as never, OWNED)
        expect(r.ok).toBe(false)
        expect(locked).toEqual(snapshot)
      }),
      { numRuns: 100 },
    )
  })

  it("rejects out-of-range and non-numeric values when unlocked", () => {
    fc.assert(
      fc.property(fc.constantFrom(...OWNED), badValue, (region, value) => {
        const snapshot = structuredClone(unlocked)
        const r = setRegionTimeOfDay(unlocked, region, value as never, OWNED)
        expect(r.ok).toBe(false)
        expect(unlocked).toEqual(snapshot)
      }),
      { numRuns: 100 },
    )
  })

  it("rejects unowned Regions when unlocked", () => {
    fc.assert(
      fc.property(
        fc.string().filter((s) => !(OWNED as readonly string[]).includes(s)),
        validValue,
        (region, value) => {
          const snapshot = structuredClone(unlocked)
          const r = setRegionTimeOfDay(unlocked, region, value as never, OWNED)
          expect(r.ok).toBe(false)
          expect(unlocked).toEqual(snapshot)
        },
      ),
      { numRuns: 100 },
    )
  })
})
