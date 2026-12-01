// Feature: buildit-mechanics-parity-rebuild, Property 33: Meteorology Center removal preserves unlock and settings
// **Validates: Requirements 15.5**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity, demolishBuilding, moveBuilding, placeBuilding } from "./engine"
import { CAPITAL_REGION_ID, METEOROLOGY_CENTER_ID, regionTimeSetting, timeControlUnlocked } from "./lighting"
import type { CityState } from "./types"

function cityWithCenter(settings: Record<string, number>): { city: CityState; centerId: string } {
  let city: CityState = { ...createInitialCity("c", 0), buildings: [], simoleons: 1_000_000, level: 50 }
  for (const spec of [
    { type: "city_hall", x: 10, y: 10 },
    { type: "street", x: 14, y: 10 },
    { type: METEOROLOGY_CENTER_ID, x: 16, y: 10 },
  ]) {
    const r = placeBuilding(city, spec, 0)
    if (!r.ok) throw new Error(r.error.message)
    city = r.state
  }
  const center = city.buildings.find((b) => b.type === METEOROLOGY_CENTER_ID)
  if (!center) throw new Error("center missing")
  return { city: { ...city, timeControlUnlocked: true, regionTimeSettings: settings }, centerId: center.id }
}

const settingsArb = fc.dictionary(
  fc.constantFrom(CAPITAL_REGION_ID, "green_valley", "sunnyseaside", "frosty_fjords"),
  fc.integer({ min: 0, max: 2399 }).map((n) => n / 100),
)

describe("Feature: buildit-mechanics-parity-rebuild, Property 33: Meteorology Center removal preserves unlock and settings", () => {
  it("demolishing the center keeps every Region Time_Setting and the unlock flag", () => {
    fc.assert(
      fc.property(settingsArb, (settings) => {
        const { city, centerId } = cityWithCenter(settings)
        const r = demolishBuilding(city, centerId, 0)
        expect(r.ok).toBe(true)
        if (!r.ok) return
        expect(r.state.buildings.some((b) => b.type === METEOROLOGY_CENTER_ID)).toBe(false)
        expect(r.state.regionTimeSettings).toEqual(settings)
        expect(r.state.timeControlUnlocked).toBe(true)
        expect(timeControlUnlocked(r.state)).toBe(true)
        for (const [id, h] of Object.entries(settings)) expect(regionTimeSetting(r.state, id)).toBe(h)
      }),
      { numRuns: 100 },
    )
  })

  it("moving the center keeps every Region Time_Setting and the unlock flag", () => {
    fc.assert(
      fc.property(settingsArb, fc.constantFrom(-1, 1), (settings, dy) => {
        const { city, centerId } = cityWithCenter(settings)
        const r = moveBuilding(city, centerId, 16, 10 + dy, undefined, 0)
        if (!r.ok) throw new Error(r.error.message)
        expect(r.ok).toBe(true)
        if (!r.ok) return
        expect(r.state.regionTimeSettings).toEqual(settings)
        expect(r.state.timeControlUnlocked).toBe(true)
        expect(timeControlUnlocked(r.state)).toBe(true)
      }),
      { numRuns: 100 },
    )
  })
})
