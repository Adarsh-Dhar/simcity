// Feature: simcity-buildit-parity, Property 38: City_Cash speed-up finishes a timer and deducts its exact cost
// **Validates: Requirements 12.5, 12.6**
import { describe, expect, it } from "vitest"
import fc from "fast-check"
import { HOUR_MS } from "../config"
import { spendCityCashSpeedup, speedupCost } from "../engine"
import { BASE_TIME, freshCity } from "../test-utils"
import type { Building, CityState } from "../types"

/** A fresh city whose first non-fixed building has a running construction timer. */
function cityWithTimer(remainingMs: number, cityCash: number): { city: CityState; id: string; now: number } {
  const now = BASE_TIME + 1000
  const base = freshCity("p38", BASE_TIME)
  const target: Building = {
    id: "p38-cottage",
    type: "cottage",
    x: 8,
    y: 8,
    rotation: 0,
    level: 1,
    status: "under_construction",
    endsAt: now + remainingMs,
    buffer: 0,
    connected: false,
    jobs: [],
  }
  const city: CityState = { ...base, cityCash, buildings: [...base.buildings, target] }
  return { city, id: target.id, now }
}

describe("Property 38: City_Cash speed-up finishes a timer and deducts its exact cost", () => {
  it("deducts the exact cost, finishes the timer and writes one ledger entry when affordable", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 72 * HOUR_MS }),
        fc.integer({ min: 0, max: 500 }),
        (remainingMs, extra) => {
          const cost = speedupCost(remainingMs)
          const { city, id, now } = cityWithTimer(remainingMs, cost + extra)
          const res = spendCityCashSpeedup(city, id, now)
          expect(res.ok).toBe(true)
          if (!res.ok) return
          expect(res.state.cityCash).toBe(city.cityCash - cost)
          const b = res.state.buildings.find((x) => x.id === id)!
          expect(b.endsAt).toBeNull()
          expect(b.status).toBe("active")
          expect(res.state.ledger.length).toBe(city.ledger.length + 1)
          const entry = res.state.ledger.at(-1)!
          expect(entry.kind).toBe("speedup")
          expect(entry.delta).toBe(-cost)
        },
      ),
      { numRuns: 100 },
    )
  })

  it("rejects with unaffordable and changes nothing when City_Cash is below the cost", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 72 * HOUR_MS }), fc.nat(1000), (remainingMs, shortBy) => {
        const cost = speedupCost(remainingMs)
        const cash = Math.max(0, cost - 1 - (shortBy % cost))
        const { city, id, now } = cityWithTimer(remainingMs, cash)
        const res = spendCityCashSpeedup(city, id, now)
        expect(res.ok).toBe(false)
        if (res.ok) return
        expect(res.error.code).toBe("unaffordable")
        expect(city.cityCash).toBe(cash)
        const b = city.buildings.find((x) => x.id === id)!
        expect(b.endsAt).toBe(now + remainingMs)
        expect(b.status).toBe("under_construction")
      }),
      { numRuns: 100 },
    )
  })
})
