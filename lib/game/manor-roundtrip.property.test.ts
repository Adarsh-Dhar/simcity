import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { EMPTY_MAXIS_MANOR, MAXIS_MANOR_MAX_COUNT, maxisManorStateOf } from "./maxisManor"
import { createInitialCity } from "./engine"
import { BASE_TIME } from "./test-utils"
import { deserializeCity, serializeCity } from "../server/cities"
import type { CityState, MaxisManorState } from "./types"

const manorArb: fc.Arbitrary<MaxisManorState> = fc.record(
  {
    level: fc.integer({ min: 0, max: MAXIS_MANOR_MAX_COUNT }),
    unlockedAt: fc.integer({ min: 0, max: 4_102_444_800_000 }),
  },
  { requiredKeys: ["level"] },
)

describe("Manor persistence round trip", () => {
  // Feature: buildit-parity-audit-remediation, Property 21: Manor state round-trips through serialization
  // **Validates: Requirements 17.10**
  it("loads an equal Manor state after serializing and deserializing the city", () => {
    fc.assert(
      fc.property(manorArb, (maxisManor) => {
        const city: CityState = { ...createInitialCity("manor-roundtrip", BASE_TIME), maxisManor }
        const row = serializeCity(city)

        const fromText = deserializeCity({ schema_version: row.schema_version, state: row.state } as never)
        const fromParsed = deserializeCity({ schema_version: row.schema_version, state: JSON.parse(row.state) } as never)

        expect(fromText.maxisManor).toEqual(maxisManor)
        expect(fromParsed.maxisManor).toEqual(maxisManor)
        expect(maxisManorStateOf(fromText)).toEqual(maxisManor)
        expect(fromText).toEqual(city)
      }),
      { numRuns: 100 },
    )
  })

  it("loads an absent Manor state as the default locked state", () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 12 }), (id) => {
        const city = createInitialCity(id, BASE_TIME)
        delete (city as { maxisManor?: MaxisManorState }).maxisManor
        const row = serializeCity(city)
        const loaded = deserializeCity({ schema_version: row.schema_version, state: row.state } as never)

        expect(loaded.maxisManor).toBeUndefined()
        expect(maxisManorStateOf(loaded)).toEqual(EMPTY_MAXIS_MANOR)
        expect(maxisManorStateOf(loaded)).toEqual({ level: 0 })
      }),
      { numRuns: 100 },
    )
  })
})
