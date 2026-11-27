// Feature: buildit-parity-gap-closure, Property 8: Rail currency collection is exact and idempotent
// **Validates: Requirements 6.9, 6.10**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity } from "../engine"
import { collectRail } from "../trains"
import type { CityState } from "../types"

function cityWith(balance: number, pendings: number[]): CityState {
  const base = createInitialCity("gap-p8", 1_000_000)
  const lines: NonNullable<CityState["rail"]>["lines"] = {}
  pendings.forEach((p, i) => {
    lines[`line-${i}`] = { trains: [], pendingRailCurrency: p }
  })
  return { ...base, railCurrency: balance, rail: { lines }, railPendingCurrency: pendings.reduce((a, b) => a + b, 0) }
}

const pendingsArb = fc.array(fc.integer({ min: 0, max: 100_000 }), { minLength: 0, maxLength: 6 })

describe("Property 8: Rail currency collection is exact and idempotent", () => {
  it("adds exactly the pending amount to railCurrency and zeroes pending", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1_000_000 }), pendingsArb, (balance, pendings) => {
        const total = pendings.reduce((a, b) => a + b, 0)
        const result = collectRail(cityWith(balance, pendings), 2_000_000)
        expect(result.ok).toBe(true)
        if (!result.ok) return
        expect(result.state.railCurrency).toBe(balance + total)
        expect(result.state.railPendingCurrency).toBe(0)
        for (const line of Object.values(result.state.rail!.lines)) expect(line.pendingRailCurrency).toBe(0)
      }),
      { numRuns: 100 },
    )
  })

  it("repeating collectRail with the same idempotency key adds the amount only once", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }),
        pendingsArb,
        fc.string({ minLength: 1, maxLength: 16 }),
        (balance, pendings, key) => {
          const total = pendings.reduce((a, b) => a + b, 0)
          const first = collectRail(cityWith(balance, pendings), 2_000_000, key)
          expect(first.ok).toBe(true)
          if (!first.ok) return
          const second = collectRail(first.state, 2_000_001, key)
          expect(second.ok).toBe(true)
          if (!second.ok) return
          expect(second.state.railCurrency).toBe(balance + total)
          expect(second.state.railPendingCurrency ?? 0).toBe(0)
        },
      ),
      { numRuns: 100 },
    )
  })
})
