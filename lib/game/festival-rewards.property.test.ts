import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { createInitialCity } from "./engine"
import { FESTIVAL_ASSIGNMENTS, STANDARD_ASSIGNMENTS } from "./contest.catalogue"
import {
  FESTIVAL_REWARD_TIERS,
  FESTIVAL_SEASON,
  claimFestivalTier,
  creditFestivalAssignmentTokens,
} from "./festival"
import type { CityState } from "./types"

const IN_SEASON = FESTIVAL_SEASON.startUtc + 1000

function cityWithEarned(earned: number, claimed: number[] = []): CityState {
  const base = createInitialCity("c", IN_SEASON)
  return { ...base, festival: { tokens: earned, earned, buildingLevels: {}, claimedTiers: claimed } }
}

// Feature: buildit-mechanics-parity-rebuild, Property 2: Rewards and credits are granted exactly once
// **Validates: Requirements 13.4, 13.5, 13.11**
describe("Property 2: festival token credit and tier claim are granted exactly once", () => {
  it("festival assignment credit adds its token amount to tokens and earned; standard assignments change nothing", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...FESTIVAL_ASSIGNMENTS),
        fc.constantFrom(...STANDARD_ASSIGNMENTS),
        fc.integer({ min: 0, max: 5000 }),
        (fa, sa, start) => {
          const city = cityWithEarned(start)
          const amount = fa.rewards.reduce((n, r) => (r.kind === "festivalTokens" ? n + r.amount : n), 0)
          const after = creditFestivalAssignmentTokens(city, fa.id)
          expect(after.festival!.tokens).toBe(start + amount)
          expect(after.festival!.earned).toBe(start + amount)
          expect(creditFestivalAssignmentTokens(city, sa.id)).toBe(city)
        },
      ),
      { numRuns: 100 },
    )
  })

  it("a tier pays out once; a repeat claim is rejected and leaves the city unchanged", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...FESTIVAL_REWARD_TIERS),
        fc.integer({ min: 0, max: 5000 }),
        (def, extra) => {
          const city = cityWithEarned(def.threshold + extra)
          const first = claimFestivalTier(city, def.tier)
          expect(first.ok).toBe(true)
          if (!first.ok) return
          expect(first.state.simoleons).toBe(city.simoleons + (def.reward.simoleons ?? 0))
          expect(first.state.cityCash).toBe(city.cityCash + (def.reward.cityCash ?? 0))
          expect(first.state.festival!.claimedTiers.filter((t) => t === def.tier)).toHaveLength(1)
          const before = JSON.stringify(first.state)
          const again = claimFestivalTier(first.state, def.tier)
          expect(again.ok === false && again.error.code).toBe("already_claimed")
          expect(JSON.stringify(first.state)).toBe(before)
        },
      ),
      { numRuns: 100 },
    )
  })

  it("an unreached tier is rejected without granting anything", () => {
    fc.assert(
      fc.property(fc.constantFrom(...FESTIVAL_REWARD_TIERS.filter((t) => t.threshold > 0)), fc.nat(), (def, n) => {
        const city = cityWithEarned(n % def.threshold)
        const r = claimFestivalTier(city, def.tier)
        expect(r.ok === false && r.error.code).toBe("not_reached")
      }),
      { numRuns: 100 },
    )
  })
})
