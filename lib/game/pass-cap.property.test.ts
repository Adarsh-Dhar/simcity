import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { awardSeasonPoints, emptyPassState, seasonWindow } from "./mayorsPass"
import { PASS_WEEKLY_POINT_CAP, SEASON_CALENDAR } from "./mayorsPass.catalogue"

const SEASON_DEF = SEASON_CALENDAR[1]
const SEASON = seasonWindow(SEASON_DEF)
// Any instant inside pass week 0 of the season.
const arbNow = fc.integer({ min: 0, max: 6 * 24 * 3600 * 1000 }).map((offset) => SEASON.startsAt + offset)
const arbAsk = fc.integer({ min: -50, max: PASS_WEEKLY_POINT_CAP * 3 })

describe("Mayor's Pass weekly cap", () => {
  // Feature: buildit-mechanics-parity-rebuild, Property 26: Weekly point awards are capped, never truncated below zero
  // **Validates: Requirements 12.8**
  it("Property 26: credited points fill the remaining room, the excess is discarded, and nothing goes below zero", () => {
    fc.assert(
      fc.property(fc.array(arbAsk, { minLength: 1, maxLength: 12 }), arbNow, (asks, now) => {
        let progress = emptyPassState(SEASON_DEF.id).progress
        for (const ask of asks) {
          const used = progress.weeklyPoints ?? 0
          const room = Math.max(0, PASS_WEEKLY_POINT_CAP - used)
          const wanted = Math.max(0, ask)
          const award = awardSeasonPoints(progress, ask, now)
          expect(award.accrual).toBe(true)
          expect(award.credited).toBe(Math.min(wanted, room))
          expect(award.discarded).toBe(wanted - award.credited)
          expect(award.credited).toBeGreaterThanOrEqual(0)
          expect(award.discarded).toBeGreaterThanOrEqual(0)
          expect(award.progress.weeklyPoints).toBeLessThanOrEqual(PASS_WEEKLY_POINT_CAP)
          expect(award.progress.points).toBe(progress.points + award.credited)
          progress = award.progress
        }
        expect(progress.points).toBeLessThanOrEqual(PASS_WEEKLY_POINT_CAP)
      }),
      { numRuns: 100 },
    )
  })
})
