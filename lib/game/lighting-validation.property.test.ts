// Feature: buildit-mechanics-parity-rebuild, Property 31: Time_Setting submissions are validated and rounded consistently
// **Validates: Requirements 15.1, 15.7, 15.8**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "./engine"
import { PRESET_HOURS, TIME_SETTING_MAX, regionTimeSetting, roundToTimeStep, setRegionTimeOfDay } from "./lighting"
import type { TimeOfDayMode } from "./lighting"
import type { CityState } from "./types"

const REGIONS = ["capital", "green_valley", "sunny_isles", "other"]
const MODES = Object.keys(PRESET_HOURS) as TimeOfDayMode[]
const valueArb = fc.oneof(
  fc.double({ min: -5, max: 30, noNaN: true }),
  fc.double({ min: 0, max: TIME_SETTING_MAX, noNaN: true }),
  fc.constantFrom(0, TIME_SETTING_MAX, 24, -0.01, NaN, Infinity, -Infinity),
  fc.constantFrom(...MODES),
  fc.constantFrom("bogus", "", "__proto__", "toString"),
)

describe("Property 31: Time_Setting validation and rounding", () => {
  it("accepts iff unlocked, numeric/mode, in range and region owned; else leaves state unchanged", () => {
    fc.assert(
      fc.property(
        valueArb,
        fc.boolean(),
        fc.subarray(REGIONS),
        fc.constantFrom(...REGIONS),
        fc.option(fc.double({ min: 0, max: TIME_SETTING_MAX, noNaN: true }), { nil: undefined }),
        (value, unlocked, ownedIds, regionId, prior) => {
          const city: CityState = {
            ...createInitialCity("c", 0),
            timeControlUnlocked: unlocked,
            ...(prior === undefined ? {} : { regionTimeSettings: { [regionId]: roundToTimeStep(prior) } }),
          }
          const before = regionTimeSetting(city, regionId)
          const validValue =
            typeof value === "string"
              ? (MODES as string[]).includes(value)
              : Number.isFinite(value) && value >= 0 && value <= TIME_SETTING_MAX
          const shouldAccept = unlocked && ownedIds.includes(regionId) && validValue
          const r = setRegionTimeOfDay(city, regionId, value as number | TimeOfDayMode, ownedIds)
          expect(r.ok).toBe(shouldAccept)
          if (r.ok) {
            const stored = regionTimeSetting(r.state, regionId)
            const expected = typeof value === "string" ? PRESET_HOURS[value as TimeOfDayMode] : roundToTimeStep(value)
            expect(stored).toBe(expected)
            expect(stored!).toBeGreaterThanOrEqual(0)
            expect(stored!).toBeLessThanOrEqual(TIME_SETTING_MAX)
          } else {
            expect(regionTimeSetting(city, regionId)).toBe(before)
            if (!unlocked) expect(r.error.message).toContain("Meteorology_Center")
            else if (!ownedIds.includes(regionId)) expect(r.error.message).toContain("Region")
            else expect(r.error.message).toContain("Invalid time value")
          }
        },
      ),
      { numRuns: 200 },
    )
  })

  it("rounds to the nearest 0.01 step", () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: TIME_SETTING_MAX, noNaN: true }), (v) => {
        const city: CityState = { ...createInitialCity("c", 0), timeControlUnlocked: true }
        const r = setRegionTimeOfDay(city, "capital", v, ["capital"])
        expect(r.ok).toBe(true)
        if (r.ok) expect(Math.abs(regionTimeSetting(r.state, "capital")! - v)).toBeLessThanOrEqual(0.005 + 1e-9)
      }),
      { numRuns: 200 },
    )
  })
})
