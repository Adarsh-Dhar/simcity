// Feature: mayors-network-online, Property 2: City serialization round trip
// **Validates: Requirements 8.10**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { deserializeCity, serializeCity } from "../cities"
import { arbCity } from "../../game/test-utils"

describe("Property 2: City serialization round trip", () => {
  it("deserialize(serialize(city)) equals the original city", () => {
    fc.assert(
      fc.property(arbCity(), (city) => {
        const s = serializeCity(city)
        expect(s.schema_version).toBe(city.schemaVersion)
        // As text.
        expect(deserializeCity(s)).toEqual(city)
        // As pg returns jsonb: already parsed.
        const parsed = JSON.parse(JSON.stringify(JSON.parse(s.state)))
        expect(deserializeCity({ schema_version: s.schema_version, state: parsed })).toEqual(city)
      }),
      { numRuns: 100 },
    )
  })
})
