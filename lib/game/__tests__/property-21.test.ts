// Feature: simcity-buildit-parity, Property 21: Same-type specialization bonuses stack additively up to a cap
// **Validates: Requirements 7.10**

import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { SPECIALIZATIONS, SPECIALIZATION_CAPS } from "../config"
import { specializationBonusFor } from "../specializations"
import type { Building } from "../types"

type BonusType = "happiness" | "taxMultiplier"

// Hot_Spots use max-not-sum overlap (Property 33), so they are excluded from additive stacking.
const allDefs = Object.values(SPECIALIZATIONS).filter((s) => s.id !== "hot_spots").flatMap((s) => s.buildings).filter((d) => !d.hotSpot)
const defsByType: Record<BonusType, typeof allDefs> = {
  happiness: allDefs.filter((d) => d.bonusType === "happiness" && d.radius > 0),
  taxMultiplier: allDefs.filter((d) => d.bonusType === "taxMultiplier" && d.radius > 0),
}

function mk(id: string, type: string, x: number, y: number): Building {
  return {
    id,
    type,
    x,
    y,
    rotation: 0,
    level: 1,
    status: "active",
    endsAt: null,
    buffer: 0,
    connected: true,
    jobs: [],
  } as Building
}

const zone = mk("zone", "cottage", 0, 0)

describe("Property 21: same-type specialization bonuses stack additively up to a cap", () => {
  for (const type of ["happiness", "taxMultiplier"] as const) {
    it(`${type}: total equals min(sum of individual bonuses, cap)`, () => {
      const defs = defsByType[type]
      fc.assert(
        fc.property(
          fc.array(fc.constantFrom(...defs), { minLength: 0, maxLength: 30 }),
          (chosen) => {
            // All specs are placed adjacent to the zone so each radius covers it.
            const buildings = [zone, ...chosen.map((d, i) => mk(`s${i}`, d.id, 2, 0))]
            const expected = Math.min(
              chosen.reduce((s, d) => s + d.bonusValue, 0),
              SPECIALIZATION_CAPS[type],
            )
            const actual = specializationBonusFor(zone, buildings, type)
            expect(actual).toBeCloseTo(expected, 9)
            expect(actual).toBeLessThanOrEqual(SPECIALIZATION_CAPS[type])
          },
        ),
        { numRuns: 100 },
      )
    })
  }

  it("never exceeds the cap even when many large bonuses stack", () => {
    const statue = defsByType.happiness.reduce((a, b) => (b.bonusValue > a.bonusValue ? b : a))
    const buildings = [zone, ...Array.from({ length: 10 }, (_, i) => mk(`s${i}`, statue.id, 2, 0))]
    expect(specializationBonusFor(zone, buildings, "happiness")).toBe(SPECIALIZATION_CAPS.happiness)
  })
})
