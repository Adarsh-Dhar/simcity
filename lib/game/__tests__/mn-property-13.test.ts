// Feature: mayors-network-online, Property 13: Price statistics stay within the observed range
// **Validates: Requirements 17.10**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { WEEK_WINDOW_MS, computePriceStats, type PricedExecution } from "../priceStats"

const NOW = 2_000_000_000_000

const arbExecution: fc.Arbitrary<PricedExecution> = fc.record({
  unitPrice: fc.integer({ min: 1, max: 100_000 }),
  quantity: fc.integer({ min: 1, max: 1_000 }),
  // Mostly inside the 7-day window, with some slightly outside it.
  executedAt: fc.integer({ min: NOW - WEEK_WINDOW_MS - 1_000_000, max: NOW }),
})

describe("Property 13: Price statistics stay within the observed range", () => {
  it("7-day VWAP lies within [min, max] of window prices and dailyLow <= dailyHigh", () => {
    fc.assert(
      fc.property(fc.array(arbExecution, { maxLength: 40 }), fc.integer({ min: 1, max: 100_000 }), (execs, ref) => {
        const stats = computePriceStats(execs, NOW, ref)
        const inWeek = execs.filter((e) => e.executedAt >= NOW - WEEK_WINDOW_MS && e.executedAt <= NOW)
        const prices = inWeek.length ? inWeek.map((e) => e.unitPrice) : [ref]
        expect(stats.weeklyAverage).toBeGreaterThanOrEqual(Math.min(...prices))
        expect(stats.weeklyAverage).toBeLessThanOrEqual(Math.max(...prices))
        expect(stats.dailyLow).toBeLessThanOrEqual(stats.dailyHigh)
      }),
      { numRuns: 200 },
    )
  })

  it("single-execution window yields that price", () => {
    const s = computePriceStats([{ unitPrice: 7, quantity: 3, executedAt: NOW - 10 }], NOW, 99)
    expect(s.weeklyAverage).toBe(7)
    expect(s.dailyLow).toBe(7)
    expect(s.dailyHigh).toBe(7)
  })
})
