// Feature: buildit-mechanics-parity-rebuild, Property 24: Ended-season rewards are never claimable
// **Validates: Requirements 12.4**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { MAYORS_PASS, PASS_TRACKS } from "./config"
import { EMPTY_PASS_CLAIMS, checkPassClaim, claimPassTier, passSeasonAt, seasonWindow } from "./mayorsPass"
import { SEASON_CALENDAR } from "./mayorsPass.catalogue"

const DAY = 86_400_000
const seasonArb = fc.constantFrom(...SEASON_CALENDAR)
const trackArb = fc.constantFrom(...PASS_TRACKS)
const tierArb = fc.integer({ min: 1, max: MAYORS_PASS.tiers })
const progressArb = fc.record({
  points: fc.integer({ min: 0, max: 1_000_000 }),
  premiumUnlocked: fc.boolean(),
  premiumPlusUnlocked: fc.boolean(),
})
// Offset at or after the season end: the boundary itself, plus random later instants.
const offsetArb = fc.oneof(fc.constant(0), fc.integer({ min: 0, max: 400 * DAY }))

describe("Property 24: Ended-season rewards are never claimable", () => {
  it("rejects every claim at or after the season end with season_ended and grants nothing", () => {
    fc.assert(
      fc.property(seasonArb, trackArb, tierArb, progressArb, offsetArb, (def, track, tier, progress, offset) => {
        const season = seasonWindow(def)
        const now = season.endsAt + offset
        // Reached the tier and unlocked every track before the season ended: still not claimable.
        const best = { ...progress, points: Math.max(progress.points, 1_000_000), premiumUnlocked: true, premiumPlusUnlocked: true }
        for (const p of [progress, best]) {
          const check = checkPassClaim(p, EMPTY_PASS_CLAIMS, track, tier, now, season)
          expect(check.ok).toBe(false)
          if (!check.ok) expect(check.code).toBe("season_ended")
          const claim = claimPassTier(p, EMPTY_PASS_CLAIMS, track, tier, now, season)
          expect(claim.ok).toBe(false)
          if (!claim.ok) expect(claim.code).toBe("season_ended")
          expect("reward" in claim).toBe(false)
        }
      }),
      { numRuns: 200 },
    )
  })

  it("rejects claims at instants outside every season when the season is looked up from the calendar", () => {
    const last = Math.max(...SEASON_CALENDAR.map((s) => Date.parse(s.endsAtUtc)))
    fc.assert(
      fc.property(trackArb, tierArb, fc.integer({ min: 0, max: 400 * DAY }), (track, tier, offset) => {
        const now = last + offset
        expect(passSeasonAt(now)).toBeUndefined()
        const progress = { points: 1_000_000, premiumUnlocked: true, premiumPlusUnlocked: true }
        const claim = claimPassTier(progress, EMPTY_PASS_CLAIMS, track, tier, now)
        expect(claim.ok).toBe(false)
        if (!claim.ok) expect(claim.code).toBe("season_ended")
      }),
      { numRuns: 100 },
    )
  })
})
