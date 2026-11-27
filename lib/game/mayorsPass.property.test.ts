import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { MAYORS_PASS, MAYORS_PASS_THRESHOLDS, PASS_TRACKS, type PassTrackId } from "./config"
import {
  EMPTY_PASS_CLAIMS,
  applyPassReward,
  checkPassClaim,
  claimPassTier,
  claimableTiers,
  awardSeasonPoints,
  emptyPassState,
  enterSeason,
  nextSeasonAfter,
  passSeasonAt,
  seasonWindow,
  tierForPoints,
  unlockTrack,
  type PassClaims,
  type PassProgress,
} from "./mayorsPass"
import { PASS_WEEKLY_POINT_CAP, PASS_WEEK_MS, SEASON_CALENDAR } from "./mayorsPass.catalogue"
import { freshCity } from "./test-utils"

const SEASON = seasonWindow(SEASON_CALENDAR[1])
const NOW = SEASON.startsAt + 3 * 24 * 3600 * 1000
const IN_SEASON = SEASON.startsAt + 1
const maxPoints = MAYORS_PASS_THRESHOLDS[MAYORS_PASS_THRESHOLDS.length - 1] * 2

const arbPoints = fc.integer({ min: 0, max: maxPoints })
const arbTrack = fc.constantFrom<PassTrackId>(...PASS_TRACKS)
const arbTier = fc.integer({ min: 1, max: MAYORS_PASS.tiers })
const progress = (points: number, premium = false, plus = false): PassProgress => ({
  points,
  premiumUnlocked: premium,
  premiumPlusUnlocked: plus,
})

describe("Mayor's Pass properties", () => {
  // Feature: buildit-parity-completion, Property 47: Pass tier is a monotonic function of points, and the Free track needs no purchase
  // **Validates: Requirements 15.2, 15.9**
  it("Property 47: tier is the highest threshold reached, monotonic, and Free is claimable unpurchased", () => {
    fc.assert(
      fc.property(arbPoints, arbPoints, (a, b) => {
        const tier = tierForPoints(a)
        const expected = MAYORS_PASS_THRESHOLDS.filter((t) => t <= a).length
        expect(tier).toBe(expected)
        const [lo, hi] = a <= b ? [a, b] : [b, a]
        expect(tierForPoints(lo)).toBeLessThanOrEqual(tierForPoints(hi))
        const free = claimableTiers(progress(a), EMPTY_PASS_CLAIMS, "free", IN_SEASON, SEASON)
        expect(free).toEqual(Array.from({ length: tier }, (_, i) => i + 1))
      }),
      { numRuns: 100 },
    )
  })

  // Feature: buildit-parity-completion, Property 48: Pass claim gating is purchase- and idempotence-correct
  // **Validates: Requirements 15.3, 15.5, 15.6**
  it("Property 48: claims are gated by purchase, succeed once, and purchase makes earned tiers claimable", () => {
    fc.assert(
      fc.property(arbPoints, arbTrack, arbTier, (points, track, tier) => {
        const unpaid = progress(points)
        const first = claimPassTier(unpaid, EMPTY_PASS_CLAIMS, track, tier, IN_SEASON, SEASON)
        const reached = tier <= tierForPoints(points)
        if (track !== "free") {
          expect(first.ok).toBe(false)
          if (!first.ok && reached) expect(first.code).toBe("locked_track")
          // purchase unlocks every earned tier
          const paid = unlockTrack(unpaid, track)
          const claimable = claimableTiers(paid, EMPTY_PASS_CLAIMS, track, IN_SEASON, SEASON)
          expect(claimable).toEqual(Array.from({ length: tierForPoints(points) }, (_, i) => i + 1))
          const after = claimPassTier(paid, EMPTY_PASS_CLAIMS, track, tier, IN_SEASON, SEASON)
          expect(after.ok).toBe(reached)
          return
        }
        expect(first.ok).toBe(reached)
        if (first.ok) {
          const again = claimPassTier(unpaid, first.claims, track, tier, IN_SEASON, SEASON)
          expect(again.ok).toBe(false)
          if (!again.ok) expect(again.code).toBe("already_claimed")
          expect(first.claims[track].filter((t) => t === tier)).toHaveLength(1)
        }
      }),
      { numRuns: 100 },
    )
  })

  // Feature: buildit-parity-completion, Property 49: Season end preserves granted content but blocks new claims
  // **Validates: Requirements 15.7**
  it("Property 49: after season end claims are rejected and previously granted content stays", () => {
    fc.assert(
      fc.property(arbTrack, arbTier, fc.integer({ min: 0, max: 10 * 24 * 3600 * 1000 }), (track, tier, overshoot) => {
        const full = progress(maxPoints, true, true)
        const claimed = claimPassTier(full, EMPTY_PASS_CLAIMS, track, tier, IN_SEASON, SEASON)
        expect(claimed.ok).toBe(true)
        if (!claimed.ok) return
        const granted = applyPassReward(freshCity("acc", IN_SEASON), claimed.reward, IN_SEASON, "k1")
        expect(granted.ok).toBe(true)

        const late = SEASON.endsAt + overshoot
        const otherTier = (tier % MAYORS_PASS.tiers) + 1
        const rejected = checkPassClaim(full, claimed.claims as PassClaims, track, otherTier, late, SEASON)
        expect(rejected.ok).toBe(false)
        if (!rejected.ok) expect(rejected.code).toBe("season_ended")
        // already-claimed state is untouched by the rejected attempt
        expect(claimed.claims[track]).toContain(tier)
        if (granted.ok) {
          for (const [id, qty] of Object.entries(claimed.reward.specialItems ?? {})) {
            if (qty) expect(granted.state.specialItems?.[id as keyof typeof granted.state.specialItems] ?? 0).toBeGreaterThan(0)
          }
        }
      }),
      { numRuns: 100 },
    )
  })
})

describe("Mayor's Pass season calendar", () => {
  it("includes the start instant, excludes the end instant and is undefined in gaps", () => {
    for (const def of SEASON_CALENDAR) {
      const w = seasonWindow(def)
      expect(passSeasonAt(w.startsAt)?.id).toBe(def.id)
      expect(passSeasonAt(w.endsAt - 1)?.id).toBe(def.id)
      expect(passSeasonAt(w.endsAt)?.id).not.toBe(def.id)
    }
    const last = seasonWindow(SEASON_CALENDAR[SEASON_CALENDAR.length - 1])
    const first = seasonWindow(SEASON_CALENDAR[0])
    expect(passSeasonAt(first.startsAt - 1)).toBeUndefined()
    expect(passSeasonAt(last.endsAt)).toBeUndefined()
    expect(passSeasonAt(Date.UTC(2026, 11, 20))).toBeUndefined()
  })

  it("finds the next season, or none after the last", () => {
    expect(nextSeasonAfter(Date.UTC(2026, 11, 20))?.id).toBe("season_2027_01")
    expect(nextSeasonAfter(SEASON.startsAt)?.id).toBe("season_2027_01")
    expect(nextSeasonAfter(Date.UTC(2030, 0, 1))).toBeUndefined()
  })

  it("rejects claims outside every season and for an ended season", () => {
    const full = progress(maxPoints, true, true)
    const gap = Date.UTC(2026, 11, 20)
    const outside = checkPassClaim(full, EMPTY_PASS_CLAIMS, "free", 1, gap)
    expect(outside.ok).toBe(false)
    const ended = checkPassClaim(full, EMPTY_PASS_CLAIMS, "free", 1, SEASON.endsAt, SEASON)
    expect(ended.ok || ended.code).toBe("season_ended")
  })

  it("starts a new season at zero points and zero claims", () => {
    const old = { ...emptyPassState("season_2026_10"), claims: { free: [1, 2], premium: [], premium_plus: [] }, progress: progress(900, true, true) }
    const next = enterSeason(old, SEASON_CALENDAR[1])
    expect(next.progress.points).toBe(0)
    expect(next.claims).toEqual(EMPTY_PASS_CLAIMS)
    expect(enterSeason(next, SEASON_CALENDAR[1])).toBe(next)
  })

  it("clamps weekly points to the cap, resets by week and disables accrual outside a season", () => {
    let p = emptyPassState("season_2026_11").progress
    const a = awardSeasonPoints(p, PASS_WEEKLY_POINT_CAP - 10, NOW)
    const b = awardSeasonPoints(a.progress, 25, NOW)
    expect(b.credited).toBe(10)
    expect(b.discarded).toBe(15)
    expect(b.progress.points).toBe(PASS_WEEKLY_POINT_CAP)
    const nextWeek = awardSeasonPoints(b.progress, 30, NOW + PASS_WEEK_MS)
    expect(nextWeek.credited).toBe(30)
    p = progress(77)
    const off = awardSeasonPoints(p, 50, Date.UTC(2026, 11, 20))
    expect(off.accrual).toBe(false)
    expect(off.progress).toBe(p)
  })
})
