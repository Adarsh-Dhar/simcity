// Feature: simcity-buildit-parity, Property 50: Achievement metrics are monotonic and never decrease
// **Validates: Requirements 15.3**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { bumpAchievement, raiseAchievementMetric } from "../achievements"
import { ACHIEVEMENTS, type AchievementMetric } from "../config"
import { freshCity } from "../test-utils"

const METRICS: AchievementMetric[] = ["population", "buildings_placed", "items_crafted", "trades_completed", "roads_built", "plots_unlocked"]

type Op = { kind: "bump" | "raise"; metric: AchievementMetric; n: number }
const arbOp: fc.Arbitrary<Op> = fc.record({
  kind: fc.constantFrom<"bump" | "raise">("bump", "raise"),
  metric: fc.constantFrom(...METRICS),
  n: fc.oneof(
    fc.integer({ min: -50, max: 500 }),
    fc.double({ noNaN: false, min: -1e6, max: 1e6 }),
    fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY),
  ),
})

describe("Property 50: Achievement metrics are monotonic and never decrease", () => {
  it("no bump/raise sequence ever lowers any achievement metric", () => {
    fc.assert(
      fc.property(fc.array(arbOp, { maxLength: 40 }), (ops) => {
        let city = freshCity()
        const metricOf = (id: string) => city.achievements[id]?.metric ?? 0
        for (const op of ops) {
          const before = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, metricOf(a.id)]))
          city = op.kind === "bump" ? bumpAchievement(city, op.metric, op.n) : raiseAchievementMetric(city, op.metric, op.n)
          for (const a of ACHIEVEMENTS) {
            const after = metricOf(a.id)
            expect(after).toBeGreaterThanOrEqual(before[a.id])
            if (a.metric !== op.metric) expect(after).toBe(before[a.id])
          }
        }
      }),
      { numRuns: 100 },
    )
  })
})
