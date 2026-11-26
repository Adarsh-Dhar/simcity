import { describe, it } from "vitest"
import * as fc from "fast-check"
import { MARKET_TAB_LIMITS as L, validateOrderInput } from "./marketplace-logic"

const inQty = (q: number) => q >= L.minQuantity && q <= L.maxQuantity
const inPrice = (p: number) => p >= L.minPrice && p <= L.maxPrice

// Integers concentrated around both range boundaries, plus wide and non-positive values.
const qtyArb = fc.oneof(
  fc.integer({ min: -10, max: 5 }),
  fc.integer({ min: L.maxQuantity - 5, max: L.maxQuantity + 5 }),
  fc.integer({ min: -2_000_000_000, max: 2_000_000_000 }),
)
const priceArb = fc.oneof(
  fc.integer({ min: -10, max: 5 }),
  fc.integer({ min: L.maxPrice - 5, max: L.maxPrice + 5 }),
  fc.integer({ min: -2_000_000_000, max: 2_100_000_000 }),
)

describe("marketplace-logic properties", () => {
  // Feature: buildit-parity-completion, Property 1: Order quantity and price validation is a hard range gate
  // **Validates: Requirements 1.5, 1.6**
  it("accepts an order iff quantity and unit price are both within range", () => {
    fc.assert(
      fc.property(qtyArb, priceArb, (quantity, price) => {
        const r = validateOrderInput(quantity, price)
        const qOk = inQty(quantity)
        const pOk = inPrice(price)
        return (
          r.ok === (qOk && pOk) &&
          (r.quantity === undefined) === qOk &&
          (r.price === undefined) === pOk
        )
      }),
      { numRuns: 200 },
    )
  })
})
