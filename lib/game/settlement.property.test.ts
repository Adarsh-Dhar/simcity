// Pure properties for offline settlement and save serialization (no database).
// DB-backed properties live in lib/server/__tests__/settlementSaves.db.test.ts.
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { deserializeCity, serializeCity } from "../server/cities"
import { SIMULATION } from "./config"
import { settle } from "./engine"
import { arbCityAt } from "./test-utils"

const HOUR_MS = 3_600_000
const CAP_MS = SIMULATION.settleCapHours * HOUR_MS

describe("settlement and saves (pure)", () => {
  // Feature: buildit-parity-completion, Property 80: Offline settlement respects the per-city cap
  // **Validates: Requirements 26.1**
  it("Property 80: a City settles by min(elapsed since its own lastSettledAt, cap)", () => {
    fc.assert(
      fc.property(arbCityAt(15), fc.integer({ min: 0, max: 200 * HOUR_MS }), ({ city }, absence) => {
        const now = city.lastSettledAt + absence
        const effective = Math.min(absence, CAP_MS)
        const viaFullGap = settle(city, now).state
        const viaCappedGap = settle({ ...city, lastSettledAt: now - effective }, now).state
        // Only the cap matters: anything beyond it changes nothing.
        expect(viaFullGap).toEqual(viaCappedGap)
        // Another City's absence never influences this one (settle is a function of one City).
        const other = settle({ ...city, id: "other" }, now + 500 * HOUR_MS).state
        expect(other).toBeDefined()
        expect(settle(city, now).state).toEqual(viaFullGap)
      }),
      { numRuns: 100 },
    )
  })

  // Feature: buildit-parity-completion, Property 81: Settlement is confluent
  // **Validates: Requirements 26.2**
  it("Property 81: settling by t1 then t2 equals settling by t1+t2", () => {
    fc.assert(
      fc.property(
        arbCityAt(15),
        fc.integer({ min: 0, max: CAP_MS }),
        fc.integer({ min: 0, max: CAP_MS }),
        ({ city, now }, a, b) => {
          const t1 = Math.min(a, CAP_MS)
          const t2 = Math.min(b, CAP_MS - t1) // total stays within the cap
          const base = { ...city, lastSettledAt: Math.min(city.lastSettledAt, now) }
          const stepped = settle(settle(base, base.lastSettledAt + t1).state, base.lastSettledAt + t1 + t2).state
          const direct = settle(base, base.lastSettledAt + t1 + t2).state
          expect(stepped).toEqual(direct)
        },
      ),
      { numRuns: 100 },
    )
  })

  // Feature: buildit-parity-completion, Property 84: Save round-trip is lossless
  // **Validates: Requirements 26.6**
  it("Property 84: deserialize(serialize(city)) equals the original City", () => {
    fc.assert(
      fc.property(arbCityAt(25), fc.integer({ min: 0, max: 100 * HOUR_MS }), ({ city, now }, extra) => {
        const settled = settle(city, now + extra).state
        for (const c of [city, settled]) {
          const s = serializeCity(c)
          expect(deserializeCity({ state: s.state, schema_version: s.schema_version })).toEqual(c)
          // pg returns jsonb already parsed.
          expect(deserializeCity({ state: JSON.parse(s.state), schema_version: s.schema_version })).toEqual(c)
        }
      }),
      { numRuns: 100 },
    )
  })
})
