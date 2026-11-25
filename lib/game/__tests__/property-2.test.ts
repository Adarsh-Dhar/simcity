// Feature: simcity-buildit-parity, Property 2: Plot expansion is a correct, idempotent-on-rejection resource exchange
// **Validates: Requirements 1.4, 1.5, 1.6, 1.7**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { PLOTS, SPECIAL_ITEM_IDS } from "../config"
import type { SpecialItemId } from "../config"
import { expandPlot } from "../engine"
import { adjacentUnlockedPlot, nextExpansionCost } from "../plots"
import type { CityState } from "../types"
import { BASE_TIME, freshCity } from "../test-utils"

const LOCKED_START = PLOTS.filter((p) => !p.startsUnlocked).map((p) => p.id)

const arbScenario = fc.record({
  /** Which non-starting plots are already unlocked (any subset, so adjacency may or may not hold). */
  extraUnlocked: fc.subarray(LOCKED_START),
  plotId: fc.constantFrom(...PLOTS.map((p) => p.id)),
  /** Whether the Inventory is built at/above the required quantities. */
  affordable: fc.boolean(),
  extras: fc.tuple(...SPECIAL_ITEM_IDS.map(() => fc.integer({ min: 0, max: 10 }))),
  shortPick: fc.nat(1000),
  shortBy: fc.nat(1000),
  noise: fc.tuple(...SPECIAL_ITEM_IDS.map(() => fc.integer({ min: 0, max: 40 }))),
})

function build(s: {
  extraUnlocked: string[]
  plotId: string
  affordable: boolean
  extras: number[]
  shortPick: number
  shortBy: number
  noise: number[]
}) {
  const base = freshCity("p2", BASE_TIME)
  const unlocked = [...base.unlockedPlots, ...s.extraUnlocked]
  const withPlots: CityState = { ...base, unlockedPlots: unlocked }
  const cost = nextExpansionCost(withPlots)
  const needed = SPECIAL_ITEM_IDS.filter((id) => (cost[id] ?? 0) > 0)
  const held = {} as Record<SpecialItemId, number>
  SPECIAL_ITEM_IDS.forEach((id, i) => {
    held[id] = s.affordable || needed.length === 0 ? (cost[id] ?? 0) + s.extras[i] : s.noise[i]
  })
  const affordable = s.affordable || needed.length === 0
  if (!affordable) {
    // Force at least one required item below its quantity.
    const id = needed[s.shortPick % needed.length]
    const need = cost[id] ?? 0
    held[id] = Math.max(0, need - 1 - (s.shortBy % need))
  }
  return { city: { ...withPlots, specialItems: held } as CityState, plotId: s.plotId, cost, affordable }
}

describe("Property 2: plot expansion is a correct, idempotent-on-rejection resource exchange", () => {
  it("holds for any city, plot and special-item inventory", () => {
    fc.assert(
      fc.property(arbScenario, (raw) => {
        const { city, plotId, cost, affordable } = build(raw)
        const res = expandPlot(city, plotId, BASE_TIME + 1000)
        const unlockedBefore = city.unlockedPlots.includes(plotId)

        if (unlockedBefore || !adjacentUnlockedPlot(city, plotId)) {
          expect(res.ok).toBe(false)
          if (!res.ok) expect(res.error.code).toBe("invalid_state")
          return
        }

        if (affordable) {
          expect(res.ok).toBe(true)
          if (!res.ok) return
          const next = res.state
          for (const id of SPECIAL_ITEM_IDS) {
            expect(next.specialItems[id]).toBe(city.specialItems[id] - (cost[id] ?? 0))
          }
          expect(next.unlockedPlots).toContain(plotId)
          expect(next.unlockedPlots.length).toBe(city.unlockedPlots.length + 1)
          const added = next.ledger.slice(city.ledger.length).filter((e) => e.kind === "special_item")
          const charged = SPECIAL_ITEM_IDS.filter((id) => (cost[id] ?? 0) > 0)
          expect(added.length).toBe(charged.length)
          for (const id of charged) {
            const entries = added.filter((e) => e.resource === id)
            expect(entries.length).toBe(1)
            expect(entries[0].delta).toBe(-(cost[id] ?? 0))
          }
        } else {
          expect(res.ok).toBe(false)
          if (res.ok) return
          expect(res.error.code).toBe("unaffordable")
          const expectedMissing: Partial<Record<SpecialItemId, number>> = {}
          for (const id of SPECIAL_ITEM_IDS) {
            const short = (cost[id] ?? 0) - city.specialItems[id]
            if ((cost[id] ?? 0) > 0 && short > 0) expectedMissing[id] = short
          }
          expect(res.error.missing).toEqual(expectedMissing)
          expect(Object.keys(expectedMissing).length).toBeGreaterThan(0)
          // Rejection leaves the input city untouched (inventory and plots).
          expect(city.unlockedPlots.includes(plotId)).toBe(false)
        }
      }),
      { numRuns: 200 },
    )
  })

  it("rejection does not alter a snapshot of the city", () => {
    fc.assert(
      fc.property(arbScenario, (raw) => {
        const { city, plotId } = build(raw)
        const snapshot = structuredClone(city)
        const res = expandPlot(city, plotId, BASE_TIME + 1000)
        if (!res.ok) expect(city).toEqual(snapshot)
      }),
      { numRuns: 100 },
    )
  })
})
