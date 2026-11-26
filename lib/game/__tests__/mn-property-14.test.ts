// Feature: mayors-network-online, Property 14: Daily volume equals the sum of same-day executions
// **Validates: Requirements 17.11**
import { describe, it, expect } from "vitest"
import fc from "fast-check"
import { computePriceStats, DAILY_WINDOW_MS, WEEK_WINDOW_MS, type PricedExecution } from "../priceStats"

const nowArb = fc.integer({ min: WEEK_WINDOW_MS, max: WEEK_WINDOW_MS * 10 })
const execArb = (now: number) =>
  fc.record({
    unitPrice: fc.integer({ min: 1, max: 10_000 }),
    quantity: fc.integer({ min: 1, max: 500 }),
    // Spans before the week window, the window edges, and slightly in the future.
    executedAt: fc.oneof(
      fc.integer({ min: now - WEEK_WINDOW_MS - 1000, max: now + 1000 }),
      fc.constantFrom(now, now - DAILY_WINDOW_MS, now - DAILY_WINDOW_MS - 1, now - WEEK_WINDOW_MS),
    ),
  })

describe("Property 14: daily volume equals the sum of same-day executions", () => {
  it("dailyVolume is the sum of quantities with executedAt in [now-24h, now]", () => {
    fc.assert(
      fc.property(
        nowArb.chain((now) => fc.tuple(fc.constant(now), fc.array(execArb(now), { maxLength: 40 }), fc.integer({ min: 1, max: 10_000 }))),
        ([now, execs, ref]: [number, PricedExecution[], number]) => {
          const expected = execs
            .filter((e) => e.executedAt >= now - DAILY_WINDOW_MS && e.executedAt <= now)
            .reduce((n, e) => n + e.quantity, 0)
          expect(computePriceStats(execs, now, ref).dailyVolume).toBe(expected)
        },
      ),
      { numRuns: 200 },
    )
  })
})
