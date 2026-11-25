// Feature: simcity-buildit-parity, Property 44: Global_Trade_HQ offers refresh exactly once per elapsed interval
// **Validates: Requirements 13.14**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { TRADE } from "../config"
import { createInitialCity } from "../engine"
import { GLOBAL_TRADE_HQ_ID, generateOffers, settleTrade } from "../trade"
import type { CityState } from "../types"

const INTERVAL = TRADE.hq.refreshIntervalMinutes * 60_000

function cityWithHQ(t0: number): CityState {
  const base = createInitialCity("p44", t0)
  return {
    ...base,
    buildings: [
      ...base.buildings,
      { id: "hq-1", type: GLOBAL_TRADE_HQ_ID, x: 0, y: 0, rotation: 0, level: 1, status: "active" } as CityState["buildings"][number],
    ],
    globalOffers: generateOffers(t0),
    globalOffersRefreshedAt: t0,
  }
}

describe("Property 44: Global_Trade_HQ offers refresh exactly once per elapsed interval", () => {
  it("advances by exactly N intervals, independent of how elapsed time is split", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1_000_000, max: 2_000_000_000 }).map((n) => n * 1000),
        fc.array(fc.integer({ min: 0, max: 3 * INTERVAL }), { minLength: 1, maxLength: 6 }),
        (t0, deltas) => {
          const total = deltas.reduce((a, b) => a + b, 0)
          const n = Math.floor(total / INTERVAL)
          const boundary = t0 + n * INTERVAL

          const once = settleTrade(cityWithHQ(t0), t0, t0 + total)

          let stepped = cityWithHQ(t0)
          let now = t0
          for (const d of deltas) {
            stepped = settleTrade(stepped, now, now + d)
            now += d
          }

          for (const c of [once, stepped]) {
            expect(c.globalOffersRefreshedAt).toBe(boundary)
            expect(c.globalOffers).toEqual(generateOffers(boundary))
          }
          // Less than one interval elapsed: offers untouched.
          if (n === 0) expect(once.globalOffers).toEqual(generateOffers(t0))
          // Re-settling the same instant never refreshes again.
          expect(settleTrade(once, t0 + total, t0 + total)).toEqual(once)
        },
      ),
      { numRuns: 100 },
    )
  })
})
