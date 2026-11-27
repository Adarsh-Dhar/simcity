import fc from "fast-check"
import { describe, it } from "vitest"
import { createInitialCity } from "./engine"
import { neoMallUnitPrice, omegaOf, sellToNeoMall } from "./omega"
import { NEO_BANK_CAPACITY } from "./omega.catalogue"
import { BASE_TIME } from "./test-utils"
import type { Building, CityState } from "./types"

const mall: Building = { id: "m", type: "neomall", x: 40, y: 40, rotation: 0, level: 1, status: "active", endsAt: null, buffer: 0, connected: true, jobs: [] }

function cityWith(stock: number, accrual: number): CityState {
  const base = createInitialCity("neo", BASE_TIME)
  return {
    ...base,
    buildings: [...base.buildings, mall],
    inventory: { ...base.inventory, metal: stock },
    omega: { ...omegaOf(base), neoBankAccrual: accrual },
  }
}

describe("Property 7: NeoBank accrual", () => {
  // Feature: buildit-mechanics-parity-rebuild, Property 7: NeoBank accrual is capped and credited atomically
  // **Validates: Requirements 7.2, 7.5**
  it("is capped at capacity and credited together with the inventory deduction", () => {
    const price = neoMallUnitPrice("metal") ?? 1
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5000 }),
        fc.integer({ min: 0, max: NEO_BANK_CAPACITY }),
        fc.integer({ min: 1, max: 5000 }),
        (stock, accrual, qtyRaw) => {
          const qty = Math.min(qtyRaw, stock)
          const city = cityWith(stock, accrual)
          const r = sellToNeoMall(city, "m", "metal", qty, BASE_TIME)
          if (!r.ok) return false
          const after = omegaOf(r.state).neoBankAccrual
          return (
            after === Math.min(NEO_BANK_CAPACITY, accrual + price * qty) &&
            after <= NEO_BANK_CAPACITY &&
            r.state.inventory.metal === stock - qty
          )
        },
      ),
      { numRuns: 200 },
    )
  })
})
