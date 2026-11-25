// Feature: simcity-buildit-parity, Property 47: Leveling carries surplus XP and grants each crossed level's reward exactly once
// **Validates: Requirements 14.1, 14.2, 14.3**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { LEVEL_REWARD, MAX_LEVEL, xpNeededForLevel } from "../config"
import { gainXp } from "../engine"
import { BASE_TIME, freshCity } from "../test-utils"

describe("Property 47: leveling carries surplus XP and grants each crossed level's reward once", () => {
  it("carries surplus, rewards every crossed level exactly once", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: MAX_LEVEL - 1 }),
        fc.double({ min: 0, max: 0.999, noNaN: true }),
        fc.integer({ min: 1, max: 200_000 }),
        (level, frac, amount) => {
          const startXp = Math.floor(xpNeededForLevel(level) * frac)
          const city = { ...freshCity(), level, xp: startXp }
          const { state, events } = gainXp(city, amount, BASE_TIME)

          // Reference computation of crossed levels and remaining XP.
          let xp = startXp + amount
          let lvl = level
          while (lvl < MAX_LEVEL && xp >= xpNeededForLevel(lvl)) {
            xp -= xpNeededForLevel(lvl)
            lvl += 1
          }
          const crossed = lvl - level

          expect(state.level).toBe(lvl)
          expect(state.xp).toBe(xp)
          if (lvl < MAX_LEVEL) expect(state.xp).toBeLessThan(xpNeededForLevel(lvl))
          const ups = events.filter((e) => e.type === "level_up")
          expect(ups.map((e) => (e.type === "level_up" ? e.level : -1))).toEqual(
            Array.from({ length: crossed }, (_, i) => level + 1 + i),
          )
          expect(state.simoleons - city.simoleons).toBe(crossed * LEVEL_REWARD.simoleons)
          expect(state.cityCash - city.cityCash).toBe(crossed * LEVEL_REWARD.cityCash)
        },
      ),
      { numRuns: 200 },
    )
  })
})
