import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { EMPTY_AIRPORT, airportStateOf } from "./airport"
import { createInitialCity } from "./engine"
import { BASE_TIME } from "./test-utils"
import { deserializeCity, serializeCity } from "../server/cities"
import type { AirportState, CityState } from "./types"

const timestamp = fc.integer({ min: 0, max: 4_102_444_800_000 })

const plane = fc.record(
  {
    destinationId: fc.constantFrom("paris", "london", "tokyo"),
    busyUntil: timestamp,
    rewardClaimable: fc.boolean(),
  },
  { requiredKeys: [] },
)

const airportArb: fc.Arbitrary<AirportState> = fc.record(
  {
    built: fc.boolean(),
    buildEndsAt: timestamp,
    planes: fc.dictionary(fc.constantFrom("plane-1", "plane-2", "plane-3", "plane-4"), plane),
  },
  { requiredKeys: ["built", "planes"] },
)

describe("Airport persistence round trip", () => {
  // Feature: buildit-parity-audit-remediation, Property 12: Airport state round-trips through persistence
  // **Validates: Requirements 15.14, 15.15**
  it("loads an equal Airport state after serializing and deserializing the city", () => {
    fc.assert(
      fc.property(airportArb, (airport) => {
        const city: CityState = { ...createInitialCity("airport-roundtrip", BASE_TIME), airport }
        const row = serializeCity(city)

        // text jsonb, and the already-parsed value pg returns
        const fromText = deserializeCity({ schema_version: row.schema_version, state: row.state } as never)
        const fromParsed = deserializeCity({ schema_version: row.schema_version, state: JSON.parse(row.state) } as never)

        expect(fromText.airport).toEqual(airport)
        expect(fromParsed.airport).toEqual(airport)
        expect(airportStateOf(fromText)).toEqual(airport)
        expect(fromText).toEqual(city)
      }),
      { numRuns: 100 },
    )
  })

  it("loads an absent Airport as the default not-built state", () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 12 }), (id) => {
        const city = createInitialCity(id, BASE_TIME)
        delete (city as { airport?: AirportState }).airport
        const row = serializeCity(city)
        const loaded = deserializeCity({ schema_version: row.schema_version, state: row.state } as never)

        expect(loaded.airport).toBeUndefined()
        expect(airportStateOf(loaded)).toEqual(EMPTY_AIRPORT)
        expect(airportStateOf(loaded)).toEqual({ built: false, planes: {} })
      }),
      { numRuns: 100 },
    )
  })
})
