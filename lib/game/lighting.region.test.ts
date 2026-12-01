// **Validates: Requirements 15.1, 15.2, 15.5, 15.6, 15.7, 15.8, 15.9**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity, placeBuilding } from "./engine"
import {
  CAPITAL_REGION_ID,
  LIGHTING_PRESETS,
  PRESET_HOURS,
  METEOROLOGY_CENTER_ID,
  lightingAt,
  lightingAtHour,
  regionTimeOfDay,
  setRegionTimeOfDay,
  timeControlUnlocked,
} from "./lighting"
import type { CityState } from "./types"

const base = (): CityState => createInitialCity("c", 0)
const unlocked = (): CityState => ({ ...base(), timeControlUnlocked: true })
const owned = [CAPITAL_REGION_ID, "green_valley"]

describe("setRegionTimeOfDay", () => {
  it("rejects while locked and leaves the city unchanged", () => {
    const city = base()
    const r = setRegionTimeOfDay(city, CAPITAL_REGION_ID, 10, owned)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error.message).toContain("Meteorology_Center")
    expect(city.regionTimeSettings).toBeUndefined()
  })

  it("rounds to the step, stores one value per region, and keeps unlock", () => {
    const a = setRegionTimeOfDay(unlocked(), CAPITAL_REGION_ID, 10.126, owned)
    expect(a.ok && a.state.regionTimeSettings).toEqual({ [CAPITAL_REGION_ID]: 10.13 })
    const b = a.ok ? setRegionTimeOfDay(a.state, CAPITAL_REGION_ID, 3, owned) : a
    expect(b.ok && Object.keys(b.state.regionTimeSettings ?? {}).length).toBe(1)
    expect(b.ok && timeControlUnlocked(b.state)).toBe(true)
  })

  it("rejects out-of-range, non-numeric and unowned regions", () => {
    for (const v of [-0.01, 23.995, 24, Number.NaN, Infinity, "abc" as never]) {
      expect(setRegionTimeOfDay(unlocked(), CAPITAL_REGION_ID, v, owned).ok).toBe(false)
    }
    const r = setRegionTimeOfDay(unlocked(), "mars", 5, owned)
    expect(!r.ok && r.error.message).toContain("mars")
  })

  it("maps presets to fixed hours", () => {
    for (const [mode, hour] of Object.entries(PRESET_HOURS)) {
      const r = setRegionTimeOfDay(unlocked(), CAPITAL_REGION_ID, mode as never, owned)
      expect(r.ok && r.state.regionTimeSettings?.[CAPITAL_REGION_ID]).toBe(hour)
    }
  })

  it("accepts any valid hour within one step of the input", () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 23.99, noNaN: true }), (h) => {
        const r = setRegionTimeOfDay(unlocked(), CAPITAL_REGION_ID, h, owned)
        expect(r.ok).toBe(true)
        if (r.ok) expect(Math.abs((r.state.regionTimeSettings?.[CAPITAL_REGION_ID] ?? 99) - h)).toBeLessThanOrEqual(0.0050001)
      }),
    )
  })
})

describe("unlock on placement", () => {
  const rich = (): CityState => ({ ...createInitialCity("c", 0), buildings: [], simoleons: 1_000_000, level: 50 })

  it("unlocks on a road-connected center and keeps it after the building is gone", () => {
    const hall = placeBuilding(rich(), { type: "city_hall", x: 10, y: 10 }, 0)
    if (!hall.ok) throw new Error(hall.error.message)
    const street = placeBuilding(hall.state, { type: "street", x: 14, y: 10 }, 0)
    if (!street.ok) throw new Error(street.error.message)
    const center = placeBuilding(street.state, { type: METEOROLOGY_CENTER_ID, x: 16, y: 10 }, 0)
    if (!center.ok) throw new Error(center.error.message)
    expect(center.state.buildings.find((b) => b.type === METEOROLOGY_CENTER_ID)?.connected).toBe(true)
    expect(center.state.timeControlUnlocked).toBe(true)
    expect(timeControlUnlocked({ ...center.state, buildings: [] })).toBe(true)
  })

  it("unlocks on placement regardless of road connectivity", () => {
    const center = placeBuilding(rich(), { type: METEOROLOGY_CENTER_ID, x: 30, y: 30 }, 0)
    if (center.ok) expect(center.state.timeControlUnlocked).toBe(true)
  })
})

describe("timeControlUnlocked", () => {
  const cityWithCenter = (status: "active" | "under_construction", endsAt: number | null, connected = false): CityState => ({
    ...base(),
    buildings: [
      {
        id: "m1",
        type: METEOROLOGY_CENTER_ID,
        x: 0,
        y: 0,
        rotation: 0,
        level: 1,
        status,
        endsAt,
        buffer: 0,
        connected,
        jobs: [],
      },
    ],
  })

  it("needs no road connection: an active or finishing center unlocks", () => {
    expect(timeControlUnlocked(cityWithCenter("active", null))).toBe(true)
    expect(timeControlUnlocked(cityWithCenter("under_construction", null))).toBe(true)
    expect(timeControlUnlocked(cityWithCenter("under_construction", 2_000), 3_000)).toBe(true)
    expect(timeControlUnlocked(cityWithCenter("under_construction", 2_000), 1_000)).toBe(false)
    expect(timeControlUnlocked(base())).toBe(false)
  })
})

describe("scene application", () => {
  it("hour drives sun, sky and windows", () => {
    expect(lightingAtHour(12).skyColor).toBe(LIGHTING_PRESETS.noon.skyColor)
    expect(lightingAtHour(0).nightLights).toBe(true)
    expect(lightingAtHour(12).nightLights).toBe(false)
    const city = { ...unlocked(), regionTimeSettings: { [CAPITAL_REGION_ID]: 18 } }
    const s = regionTimeOfDay(city, CAPITAL_REGION_ID)
    expect(lightingAt(s, 123).skyColor).toBe(LIGHTING_PRESETS.sunset.skyColor)
  })
})
