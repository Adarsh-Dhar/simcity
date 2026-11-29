// Feature: simcity-buildit-parity, Property 42: Simulated listing purchases follow the price-rate curve and conserve accounting
// **Validates: Requirements 13.6, 13.7**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { HOUR_MS, MARKET, TRADE, SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES } from "../config"
import { netOfFee, saleRateMultiplier, settleTrade } from "../trade"
import type { StorableId, TradeListing } from "../types"
import { BASE_TIME, freshCity } from "../test-utils"

const ITEMS = Object.keys(SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES) as StorableId[]

describe("Property 42: Simulated listing purchases follow the price-rate curve and conserve accounting", () => {
  it("rate multiplier is non-increasing in price and zero above the band", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1000 }),
        fc.double({ min: 0, max: 3, noNaN: true }),
        fc.double({ min: 0, max: 3, noNaN: true }),
        (reference, a, b) => {
          const [lo, hi] = a <= b ? [a, b] : [b, a]
          const mLo = saleRateMultiplier(lo * reference, reference)
          const mHi = saleRateMultiplier(hi * reference, reference)
          expect(mLo).toBeGreaterThanOrEqual(mHi)
          expect(mLo).toBeGreaterThanOrEqual(0)
          expect(mLo).toBeLessThanOrEqual(1)
          if (hi * reference > reference * (1 + MARKET.priceBandFraction)) expect(mHi).toBe(0)
        },
      ),
      { numRuns: 100 },
    )
  })

  it("simulated purchases reduce quantity by the units sold and add the fee-net proceeds", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...ITEMS),
        fc.integer({ min: 1, max: 60 }),
        fc.double({ min: 0.5, max: 1.8, noNaN: true }),
        fc.integer({ min: 0, max: 23 * HOUR_MS }),
        fc.double({ min: 0, max: 0.99, noNaN: true }),
        (itemId, qty, priceFactor, elapsed, carry) => {
          const reference = SIMULATED_SIMULATED_RESOURCE_REFERENCE_PRICES[itemId]
          const price = Math.max(1, Math.round(reference * priceFactor))
          const base = freshCity("p42", BASE_TIME)
          const listing: TradeListing = {
            id: "lst-p42",
            buildingId: "depot",
            itemId,
            qty,
            price,
            expiresAt: BASE_TIME + TRADE.listingDurationHours * HOUR_MS,
            proceeds: 0,
            saleCarry: carry,
          }
          const city = { ...base, tradeListings: [listing] }
          const out = settleTrade(city, BASE_TIME, BASE_TIME + elapsed)

          const rate = TRADE.baseSalesPerHour * saleRateMultiplier(price, reference)
          const total = rate > 0 ? carry + (rate * elapsed) / HOUR_MS : 0
          const expectedUnits = rate > 0 ? Math.min(qty, Math.floor(total + 1e-9)) : 0

          const after = out.tradeListings.find((l) => l.id === listing.id)
          if (qty - expectedUnits === 0 && expectedUnits > 0) {
            // sold out: listing remains only to hold proceeds
            expect(after?.qty ?? 0).toBe(0)
          } else {
            expect(after).toBeDefined()
            expect(after!.qty).toBe(qty - expectedUnits)
          }
          const proceeds = after?.proceeds ?? 0
          expect(proceeds).toBe(expectedUnits > 0 ? netOfFee(expectedUnits * price) : 0)
          expect(proceeds).toBe(Math.floor(expectedUnits * price * (1 - MARKET.sellFeeFraction)))
          if (price > reference * (1 + MARKET.priceBandFraction)) {
            expect(expectedUnits).toBe(0)
            expect(after!.qty).toBe(qty)
          }
        },
      ),
      { numRuns: 200 },
    )
  })
})
