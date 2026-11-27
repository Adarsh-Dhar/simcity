import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { createInitialCity } from "./engine"
import { FESTIVAL_SEASON, expireFestivalTokens } from "./festival"
import { FESTIVAL_TOKEN_EXPIRY } from "./festival.catalogue"
import type { CityState } from "./types"

function cityWithTokens(tokens: number): CityState {
  const base = createInitialCity("c", FESTIVAL_SEASON.startUtc + 1000)
  return { ...base, festival: { tokens, earned: tokens, buildingLevels: {}, claimedTiers: [] } }
}

describe("festival token expiry", () => {
  // Feature: buildit-mechanics-parity-rebuild, Property 29: Festival_Token balance resets by the sourced expiry rule
  // **Validates: Requirements 13.8**
  it("resulting balance follows the sourced rule and expired = before - after", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1_000_000 }), fc.integer({ min: 0, max: 10_000_000_000 }), (tokens, offset) => {
        const city = cityWithTokens(tokens)
        const now = FESTIVAL_SEASON.endUtc + offset
        const r = expireFestivalTokens(city, now)
        const expected = tokens <= 0 ? tokens : Math.floor(tokens * FESTIVAL_TOKEN_EXPIRY.keepFraction)
        expect(r.state.festival?.tokens).toBe(expected)
        expect(r.expired).toBe(tokens - expected)
      }),
      { numRuns: 100 },
    )
  })
})
