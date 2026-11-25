// Feature: simcity-buildit-parity, Property 51: Achievement tiers become ready exactly when crossed, including multi-tier jumps
// **Validates: Requirements 15.4**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { bumpAchievement } from "../achievements"
import { claimAchievementTier } from "../achievements"
import { ACHIEVEMENTS, ACHIEVEMENT_ACTION_AMOUNTS } from "../config"
import { BASE_TIME, freshCity } from "../test-utils"

const arbCase = fc.record({
  def: fc.constantFrom(...ACHIEVEMENTS),
  start: fc.integer({ min: 0, max: 600 }),
  count: fc.integer({ min: 1, max: 20000 }),
})

describe("Property 51: Achievement tiers become ready exactly when crossed", () => {
  it("a tier is claimable after a bump iff its threshold is reached, including multi-tier jumps", () => {
    fc.assert(
      fc.property(arbCase, ({ def, start, count }) => {
        const base = freshCity()
        const city = { ...base, achievements: { ...base.achievements, [def.id]: { id: def.id, metric: start, claimedTiers: [] } } }
        const amount = Math.floor(count * ACHIEVEMENT_ACTION_AMOUNTS[def.metric])
        const after = start + amount
        const bumped = bumpAchievement(city, def.metric, count)
        expect(bumped.achievements[def.id].metric).toBe(after)

        def.tiers.forEach((threshold, i) => {
          const before = claimAchievementTier(city, def.id, i, BASE_TIME)
          const now = claimAchievementTier(bumped, def.id, i, BASE_TIME)
          expect(before.ok).toBe(start >= threshold)
          expect(now.ok).toBe(after >= threshold)
          if (!now.ok) expect(now.error.code).toBe("invalid_state")
          // Newly crossed in this update: not ready before, ready after.
          if (start < threshold && after >= threshold) {
            expect(before.ok).toBe(false)
            expect(now.ok).toBe(true)
          }
        })
      }),
      { numRuns: 100 },
    )
  })
})
