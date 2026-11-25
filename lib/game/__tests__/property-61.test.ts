// Feature: simcity-buildit-parity, Property 61: City serialization round-trips
// **Validates: Requirements 17.9**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { SAVE_VERSION, deserializeSavedCity, serializeSavedCity } from "../../accounts"
import { arbCity } from "../test-utils"

describe("Property 61: City serialization round-trips", () => {
  it("deserialize(serialize(city)) is equivalent to the original city", () => {
    fc.assert(
      fc.property(arbCity(), (city) => {
        const restored = deserializeSavedCity(serializeSavedCity({ city }))
        expect(restored).not.toBeNull()
        expect(restored!.v).toBe(SAVE_VERSION)
        expect(restored!.city).toEqual({ ...city, schemaVersion: SAVE_VERSION })
        // Re-serializing is stable.
        expect(serializeSavedCity(restored!)).toBe(serializeSavedCity({ city }))
      }),
      { numRuns: 100 },
    )
  })
})
