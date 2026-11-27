// Feature: buildit-mechanics-parity-rebuild, Property 32: Time_Setting round-trips through save and load
// **Validates: Requirements 15.10**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { deserializeSavedCity, migrateCity, serializeSavedCity } from "../accounts"
import { createInitialCity } from "./engine"
import { CAPITAL_REGION_ID, regionTimeSetting } from "./lighting"
import type { CityState } from "./types"

const regionIds = [CAPITAL_REGION_ID, "green_valley", "sunnyseaside", "frosty_fjords", "limestone_cliffs"]

const settingsArb = fc.dictionary(
  fc.constantFrom(...regionIds),
  fc.integer({ min: 0, max: 2399 }).map((n) => n / 100),
)

describe("Feature: buildit-mechanics-parity-rebuild, Property 32: Time_Setting round-trips through save and load", () => {
  it("serialize, deserialize and migrate return the saved Time_Setting for every Region", () => {
    fc.assert(
      fc.property(settingsArb, (settings) => {
        const city: CityState = { ...createInitialCity("c", 0), timeControlUnlocked: true, regionTimeSettings: settings }
        const loaded = deserializeSavedCity(serializeSavedCity({ city, v: 0 as never }))
        expect(loaded).not.toBeNull()
        if (!loaded) return
        const migrated = migrateCity(loaded).saved.city
        for (const candidate of [loaded.city, migrated]) {
          expect(candidate.regionTimeSettings).toEqual(settings)
          for (const id of regionIds) expect(regionTimeSetting(candidate, id)).toBe(settings[id])
        }
      }),
      { numRuns: 100 },
    )
  })

  it("keeps Time_Settings when migrating an older save version", () => {
    fc.assert(
      fc.property(settingsArb, (settings) => {
        const city: CityState = { ...createInitialCity("c", 0), regionTimeSettings: settings }
        const migrated = migrateCity({ city, v: 4 as never }).saved.city
        expect(migrated.regionTimeSettings).toEqual(settings)
      }),
      { numRuns: 100 },
    )
  })
})
