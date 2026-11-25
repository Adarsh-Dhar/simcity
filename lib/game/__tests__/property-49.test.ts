// Feature: simcity-buildit-parity, Property 49: Objective claim is a single-use state transition
// **Validates: Requirements 14.12**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { claimObjective } from "../engine"
import type { Objective } from "../types"
import { BASE_TIME, freshCity } from "../test-utils"

const arbObjective: fc.Arbitrary<Objective> = fc
  .record({
    rewardCoins: fc.integer({ min: 0, max: 5000 }),
    rewardXp: fc.integer({ min: 0, max: 200 }),
    goal: fc.integer({ min: 1, max: 100 }),
  })
  .map(({ rewardCoins, rewardXp, goal }) => ({
    id: "obj-p49",
    kind: "place_building",
    target: "any",
    description: "Property 49 objective",
    progress: goal,
    goal,
    rewardCoins,
    rewardXp,
    completed: true,
    claimed: false,
  }))

describe("Property 49: Objective claim is a single-use state transition", () => {
  it("grants the reward once, then rejects a repeat claim with already_settled and no state change", () => {
    fc.assert(
      fc.property(arbObjective, (objective) => {
        const city = { ...freshCity(), objectives: [objective] }
        const first = claimObjective(city, objective.id, BASE_TIME)
        expect(first.ok).toBe(true)
        if (!first.ok) return

        const claimed = first.state.objectives.find((o) => o.id === objective.id)
        expect(claimed?.claimed).toBe(true)
        // Level-ups triggered by the XP award may add further simoleons.
        expect(first.state.simoleons).toBeGreaterThanOrEqual(city.simoleons + objective.rewardCoins)
        expect(first.state.cityCash).toBeGreaterThanOrEqual(city.cityCash)
        expect(first.state.level * 1e9 + first.state.xp).toBeGreaterThanOrEqual(city.level * 1e9 + city.xp)

        const second = claimObjective(first.state, objective.id, BASE_TIME + 1000)
        expect(second.ok).toBe(false)
        if (second.ok) return
        expect(second.error.code).toBe("already_settled")
        // The rejected repeat does not return a new state; the claimed state is untouched.
        const again = claimObjective(first.state, objective.id, BASE_TIME + 2000)
        expect(again.ok).toBe(false)
        expect(first.state.objectives[0].claimed).toBe(true)
      }),
      { numRuns: 100 },
    )
  })
})
