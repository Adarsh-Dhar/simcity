// Feature: buildit-mechanics-parity-rebuild, Property 2: Rewards and credits are granted exactly once
// **Validates: Requirements 12.10**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { MAYORS_PASS, PASS_TRACKS } from "./config"
import { EMPTY_PASS_CLAIMS, claimPassTier, seasonWindow, type PassClaims } from "./mayorsPass"
import { SEASON_CALENDAR } from "./mayorsPass.catalogue"

const seasonArb = fc.constantFrom(...SEASON_CALENDAR)
const trackArb = fc.constantFrom(...PASS_TRACKS)
const tierArb = fc.integer({ min: 1, max: MAYORS_PASS.tiers })
const attemptsArb = fc.array(fc.tuple(trackArb, tierArb), { minLength: 1, maxLength: 40 })

describe("Property 2: Rewards and credits are granted exactly once (Pass tier claim)", () => {
  it("grants each (track, tier) reward at most once however often it is claimed", () => {
    fc.assert(
      fc.property(seasonArb, attemptsArb, fc.integer({ min: 0, max: 1_000_000 }), (def, attempts, offsetSeed) => {
        const season = seasonWindow(def)
        const now = season.startsAt + (offsetSeed % (season.endsAt - season.startsAt))
        const progress = { points: 10_000_000, premiumUnlocked: true, premiumPlusUnlocked: true, seasonId: def.id }
        let claims: PassClaims = EMPTY_PASS_CLAIMS
        const granted = new Map<string, number>()
        for (const [track, tier] of attempts) {
          const key = `${track}:${tier}`
          const res = claimPassTier(progress, claims, track, tier, now, season)
          if (res.ok) {
            granted.set(key, (granted.get(key) ?? 0) + 1)
            claims = res.claims
          } else {
            expect(res.code).toBe("already_claimed")
            expect(claims[track]).toContain(tier)
            expect("reward" in res).toBe(false)
          }
        }
        const distinct = new Set(attempts.map(([t, n]) => `${t}:${n}`))
        expect(granted.size).toBe(distinct.size)
        for (const count of granted.values()) expect(count).toBe(1)
        for (const track of PASS_TRACKS) {
          expect(new Set(claims[track]).size).toBe(claims[track].length)
        }
      }),
      { numRuns: 100 },
    )
  })

  it("rejects an immediate repeat claim and leaves the claims set unchanged", () => {
    fc.assert(
      fc.property(seasonArb, trackArb, tierArb, (def, track, tier) => {
        const season = seasonWindow(def)
        const now = season.startsAt
        const progress = { points: 10_000_000, premiumUnlocked: true, premiumPlusUnlocked: true, seasonId: def.id }
        const first = claimPassTier(progress, EMPTY_PASS_CLAIMS, track, tier, now, season)
        expect(first.ok).toBe(true)
        if (!first.ok) return
        const second = claimPassTier(progress, first.claims, track, tier, now, season)
        expect(second.ok).toBe(false)
        if (!second.ok) expect(second.code).toBe("already_claimed")
        expect(first.claims[track]).toEqual([tier])
      }),
      { numRuns: 100 },
    )
  })
})
