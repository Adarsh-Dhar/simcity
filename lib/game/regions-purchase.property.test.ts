import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { createInitialCity, storageFree } from "./engine"
import { OFFICIAL_REGIONS, purchaseRegionalGood } from "./regions"

const NOW = 1_700_000_000_000

const arbGood = fc.constantFrom(
  ...OFFICIAL_REGIONS.flatMap((r) => r.regionalGoods.map((g) => ({ regionId: r.id, goodId: g.id, price: g.price }))),
)

describe("Regional_Good purchase", () => {
  // Feature: buildit-mechanics-parity-rebuild, Property 1: Purchases and upgrades are all-or-nothing
  /** **Validates: Requirements 2.9, 2.10** */
  it("succeeds with full debit and grant iff every precondition holds, else leaves state unchanged", () => {
    fc.assert(
      fc.property(
        arbGood,
        fc.integer({ min: -1, max: 40 }),
        fc.integer({ min: 0, max: 5000 }),
        fc.integer({ min: 0, max: 3 }),
        (g, qty, extraBalance, balanceMode) => {
          const base = createInitialCity("p", NOW)
          const free = storageFree(base)
          const cost = (g.price ?? 0) * qty
          // balanceMode 0: exact cost, 1: one short, else arbitrary balance
          const balance = balanceMode === 0 ? Math.max(0, cost) : balanceMode === 1 ? Math.max(0, cost - 1) : extraBalance
          const city = { ...base, regionalCurrency: { [g.regionId]: balance } }
          const before = JSON.stringify(city)

          const r = purchaseRegionalGood(city, g.regionId, g.goodId, qty)

          expect(JSON.stringify(city)).toBe(before)
          const valid = qty >= 1
          const enoughCurrency = valid && balance >= cost
          const enoughStorage = valid && qty <= free
          if (valid && enoughCurrency && enoughStorage) {
            expect(r.ok).toBe(true)
            if (!r.ok) return
            expect(r.state.regionalCurrency?.[g.regionId]).toBe(balance - cost)
            const held = (city.inventory as Record<string, number | undefined>)[g.goodId] ?? 0
            expect((r.state.inventory as Record<string, number>)[g.goodId]).toBe(held + qty)
          } else {
            expect(r.ok).toBe(false)
            if (r.ok) return
            const expected = !valid ? "invalid_state" : !enoughCurrency ? "insufficient_funds" : "storage_full"
            expect(r.error.code).toBe(expected)
          }
        },
      ),
      { numRuns: 200 },
    )
  })
})
