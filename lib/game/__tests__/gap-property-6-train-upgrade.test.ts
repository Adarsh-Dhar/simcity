// Feature: buildit-parity-gap-closure, Property 6: Train upgrade is a currency-and-level gate
// **Validates: Requirements 6.5, 6.6**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "../engine"
import { trainUpgradeCost, upgradeTrain } from "../trains"
import { TRAINS } from "../tuning"
import type { CityState } from "../types"

const LINE = "line-1"
const TRAIN = "line-1-train-1"

function cityWith(level: number, railCurrency: number): CityState {
  const base = createInitialCity("gap-p6", 1_000_000)
  return {
    ...base,
    railCurrency,
    rail: { lines: { [LINE]: { trains: [{ id: TRAIN, lineId: LINE, level }], pendingRailCurrency: 0 } } },
  }
}

describe("Property 6: Train upgrade is a currency-and-level gate", () => {
  it("succeeds, deducts exactly the cost and adds one level when level < max and currency suffices", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: TRAINS.maxLevel - 1 }),
        fc.integer({ min: 0, max: 10_000 }),
        (level, extra) => {
          const cost = trainUpgradeCost(level)
          const balance = cost + extra
          const result = upgradeTrain(cityWith(level, balance), LINE, TRAIN, 2_000_000)
          expect(result.ok).toBe(true)
          if (!result.ok) return
          expect(result.state.railCurrency).toBe(balance - cost)
          expect(result.state.rail!.lines[LINE].trains[0].level).toBe(level + 1)
        },
      ),
      { numRuns: 100 },
    )
  })

  it("rejects and leaves the city unchanged when Rail_Currency is insufficient", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: TRAINS.maxLevel - 1 }), fc.double({ min: 0, max: 1, noNaN: true, maxExcluded: true }), (level, frac) => {
        const cost = trainUpgradeCost(level)
        const city = cityWith(level, Math.floor(cost * frac))
        const snapshot = JSON.stringify(city)
        const result = upgradeTrain(city, LINE, TRAIN, 2_000_000)
        expect(result.ok).toBe(false)
        expect(JSON.stringify(city)).toBe(snapshot)
      }),
      { numRuns: 100 },
    )
  })

  it("rejects and leaves the city unchanged at max level regardless of currency", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1_000_000 }), (balance) => {
        const city = cityWith(TRAINS.maxLevel, balance)
        const snapshot = JSON.stringify(city)
        const result = upgradeTrain(city, LINE, TRAIN, 2_000_000)
        expect(result.ok).toBe(false)
        expect(JSON.stringify(city)).toBe(snapshot)
      }),
      { numRuns: 100 },
    )
  })
})
