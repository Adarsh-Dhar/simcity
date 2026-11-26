// Requirements: 17.3, 17.4, 17.5, 17.10, 17.11
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { HOUR_MS } from "./config"
import { computePriceStats, DAILY_WINDOW_MS, WEEK_WINDOW_MS, type PricedExecution } from "./priceStats"

const NOW = 1_700_000_000_000
const REF = 50

describe("computePriceStats", () => {
  it("falls back to the reference price with no executions in 7 days (17.4)", () => {
    const old: PricedExecution = { unitPrice: 9, quantity: 3, executedAt: NOW - WEEK_WINDOW_MS - 1 }
    expect(computePriceStats([old], NOW, REF)).toEqual({ last: REF, dailyHigh: REF, dailyLow: REF, dailyVolume: 0, weeklyAverage: REF })
  })

  it("uses the latest price with zero volume when only older than 24h (17.5)", () => {
    const e = [
      { unitPrice: 40, quantity: 2, executedAt: NOW - 3 * DAILY_WINDOW_MS },
      { unitPrice: 60, quantity: 2, executedAt: NOW - 2 * DAILY_WINDOW_MS },
    ]
    expect(computePriceStats(e, NOW, REF)).toEqual({ last: 60, dailyHigh: 60, dailyLow: 60, dailyVolume: 0, weeklyAverage: 50 })
  })

  it("computes last, daily high/low/volume and the weighted average (17.3)", () => {
    const e = [
      { unitPrice: 10, quantity: 1, executedAt: NOW - 2 * DAILY_WINDOW_MS },
      { unitPrice: 20, quantity: 3, executedAt: NOW - 2 * HOUR_MS },
      { unitPrice: 30, quantity: 1, executedAt: NOW - HOUR_MS },
    ]
    expect(computePriceStats(e, NOW, REF)).toEqual({ last: 30, dailyHigh: 30, dailyLow: 20, dailyVolume: 4, weeklyAverage: 20 })
  })
})

const arbExec = fc.record({
  unitPrice: fc.integer({ min: 1, max: 5000 }),
  quantity: fc.integer({ min: 1, max: 999 }),
  executedAt: fc.integer({ min: NOW - 9 * 24 * HOUR_MS, max: NOW }),
})

describe("price statistics properties", () => {
  it("average is within [min, max], low <= high, and volume is the 24h sum", () => {
    fc.assert(
      fc.property(fc.array(arbExec, { maxLength: 40 }), (execs) => {
        const s = computePriceStats(execs, NOW, REF)
        const week = execs.filter((e) => e.executedAt >= NOW - WEEK_WINDOW_MS)
        if (week.length > 0) {
          expect(s.weeklyAverage).toBeGreaterThanOrEqual(Math.min(...week.map((e) => e.unitPrice)))
          expect(s.weeklyAverage).toBeLessThanOrEqual(Math.max(...week.map((e) => e.unitPrice)))
        }
        expect(s.dailyLow).toBeLessThanOrEqual(s.dailyHigh)
        const volume = execs.filter((e) => e.executedAt >= NOW - DAILY_WINDOW_MS).reduce((n, e) => n + e.quantity, 0)
        expect(s.dailyVolume).toBe(volume)
      }),
    )
  })
})

import { computeDailySeries, DAILY_WINDOW_MS as DAY_MS } from "./priceStats"
describe("computeDailySeries (Req 17.6)", () => {
  const now = 10 * DAY_MS
  it("returns 7 points with volume-weighted averages and null for empty days", () => {
    const s = computeDailySeries(
      [
        { unitPrice: 10, quantity: 1, executedAt: now - 1000 },
        { unitPrice: 20, quantity: 3, executedAt: now - 2000 },
        { unitPrice: 8, quantity: 2, executedAt: now - 2 * DAY_MS - 5 },
        { unitPrice: 99, quantity: 1, executedAt: now - 7 * DAY_MS },
      ],
      now,
    )
    expect(s).toHaveLength(7)
    expect(s[6].averagePrice).toBe(17.5)
    expect(s[4].averagePrice).toBe(8)
    expect(s[0].averagePrice).toBeNull()
    expect(s.filter((p) => p.averagePrice !== null)).toHaveLength(2)
  })
})
