// Feature: simcity-buildit-parity, Property 60: Every serialized City carries an integer schema version
// **Validates: Requirements 17.7**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { SAVE_VERSION, serializeSavedCity } from "../../accounts"
import { arbCity } from "../test-utils"

describe("Property 60: Every serialized City carries an integer schema version", () => {
  it("serializeSavedCity stamps an integer schemaVersion inside the city", () => {
    fc.assert(
      fc.property(arbCity(), (city) => {
        // Even when the incoming city has a missing or bogus version.
        const parsed = JSON.parse(serializeSavedCity({ city: { ...city, schemaVersion: undefined as unknown as number } }))
        expect(Number.isInteger(parsed.city.schemaVersion)).toBe(true)
        expect(parsed.city.schemaVersion).toBe(SAVE_VERSION)
      }),
      { numRuns: 100 },
    )
  })
})
