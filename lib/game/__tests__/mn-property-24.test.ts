// Feature: mayors-network-online, Property 24: A Season tier reward is claimable at most once
// **Validates: Requirements 27.14**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { SEASON_CONFIG, addProgress, claimTier, emptyProgress, type SeasonProgress } from "../seasons"

type Step = { kind: "progress"; action: string } | { kind: "claim"; tier: number }

const arbStep: fc.Arbitrary<Step> = fc.oneof(
  fc.constantFrom("placeBuilding", "upgradeBuilding", "expandPlot", "collectTaxes", "other").map(
    (action): Step => ({ kind: "progress", action }),
  ),
  fc.integer({ min: -1, max: SEASON_CONFIG.tiers.length }).map((tier): Step => ({ kind: "claim", tier })),
)

describe("Property 24: Season tier reward is claimable at most once", () => {
  it("grants each tier at most once across any sequence of increments and claims", () => {
    fc.assert(
      fc.property(fc.array(arbStep, { maxLength: 200 }), (steps) => {
        let p: SeasonProgress = emptyProgress(0)
        const granted = new Map<number, number>()
        for (const s of steps) {
          if (s.kind === "progress") {
            p = addProgress(p, s.action)
          } else {
            const r = claimTier(p, s.tier)
            if (r.ok) {
              granted.set(s.tier, (granted.get(s.tier) ?? 0) + 1)
              expect(r.simoleons).toBe(SEASON_CONFIG.tiers[s.tier].simoleons)
              p = r.progress
            } else if (granted.has(s.tier)) {
              expect(r.error).toBe("tier_already_claimed")
            }
          }
        }
        for (const n of granted.values()) expect(n).toBe(1)
        expect(new Set(p.claimed).size).toBe(p.claimed.length)
      }),
      { numRuns: 100 },
    )
  })
})
