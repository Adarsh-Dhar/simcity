// Feature: buildit-mechanics-parity-rebuild, Property 27: Reward claimability requires both threshold and track unlock
// **Validates: Requirements 12.9**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { MAYORS_PASS, PASS_TRACKS } from "./config"
import { EMPTY_PASS_CLAIMS, checkPassClaim, claimableTiers, seasonWindow } from "./mayorsPass"
import { SEASON_CALENDAR } from "./mayorsPass.catalogue"

const seasonArb = fc.constantFrom(...SEASON_CALENDAR)
const trackArb = fc.constantFrom(...PASS_TRACKS)
const progressArb = fc.record({
  points: fc.oneof(fc.integer({ min: 0, max: 200_000 }), fc.constant(0)),
  premiumUnlocked: fc.boolean(),
  premiumPlusUnlocked: fc.boolean(),
})

describe("Property 27: Reward claimability requires both threshold and track unlock", () => {
  it("a tier is claimable on a track iff points reach its threshold and the track is unlocked", () => {
    fc.assert(
      fc.property(seasonArb, trackArb, progressArb, fc.double({ min: 0, max: 0.999, noNaN: true }), (def, track, progress, frac) => {
        const season = seasonWindow(def)
        const now = Math.floor(season.startsAt + frac * (season.endsAt - season.startsAt))
        const unlocked =
          track === "free" || (track === "premium" ? progress.premiumUnlocked || progress.premiumPlusUnlocked : progress.premiumPlusUnlocked)
        const claimable = claimableTiers(progress, EMPTY_PASS_CLAIMS, track, now, season)
        for (let tier = 1; tier <= MAYORS_PASS.tiers; tier++) {
          const reached = progress.points >= def.tiers[tier - 1].threshold
          const check = checkPassClaim(progress, EMPTY_PASS_CLAIMS, track, tier, now, season)
          expect(check.ok).toBe(reached && unlocked)
          expect(claimable.includes(tier)).toBe(reached && unlocked)
          if (!unlocked) expect(check.ok).toBe(false)
        }
      }),
      { numRuns: 200 },
    )
  })
})
