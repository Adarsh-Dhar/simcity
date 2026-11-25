// Feature: simcity-buildit-parity, Property 57: Schema migration preserves all City data while upgrading the version
// **Validates: Requirements 17.3**
import fc from "fast-check"
import { describe, expect, it } from "vitest"

import { SAVE_VERSION, migrateCity } from "../../accounts"
import type { CityState } from "../types"
import { arbCity } from "../test-utils"

describe("Property 57: migration preserves all City data while upgrading the version", () => {
  it("keeps every field of an older-version city and stamps the current version", () => {
    fc.assert(
      fc.property(arbCity(15), fc.constantFrom(4, SAVE_VERSION), (city, v) => {
        const stored = { city: { ...city, schemaVersion: v } as CityState, v }
        const { saved } = migrateCity(stored)
        expect(saved.v).toBe(SAVE_VERSION)
        expect(saved.city.schemaVersion).toBe(SAVE_VERSION)
        expect({ ...saved.city, schemaVersion: 0 }).toEqual({ ...city, schemaVersion: 0 })
      }),
      { numRuns: 100 },
    )
  })

  it("carries legacy integer coins over as simoleons without other data loss", () => {
    fc.assert(
      fc.property(arbCity(10), fc.nat(1_000_000), (city, coins) => {
        const { simoleons: _drop, ...rest } = city
        const stored = { city: { ...rest, coins } as unknown as CityState, v: 4 }
        const { saved, messages } = migrateCity(stored)
        expect(saved.v).toBe(SAVE_VERSION)
        expect(saved.city.simoleons).toBe(coins)
        expect(messages).toEqual([])
        expect({ ...saved.city, schemaVersion: 0, simoleons: 0 }).toEqual({ ...city, schemaVersion: 0, simoleons: 0 })
      }),
      { numRuns: 100 },
    )
  })
})
